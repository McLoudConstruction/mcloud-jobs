import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from '../../../../lib/supabaseAdmin';
import { sendMail } from '../../../../lib/sendMail';
import { logCommunication } from '../../../../lib/logCommunication';
import { buildChangeOrder, formatMoney, signedMoney } from '../../../../lib/billing';
import { renderChangeOrderPdf, changeOrderPdfName } from '../../../../lib/pdf/billingPdf';
import { buildChangeOrderApprovedEmail } from '../../../../lib/emailTemplates';

// POST { changeOrderId }: emails the person who just approved a change order a
// PDF copy (signature plus approval record). Safe to call twice: it sends once.
// Reads run as the caller, so they only get what their own access allows.
export async function POST(request) {
  try {
    const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) return Response.json({ error: 'Not signed in.' }, { status: 401 });
    const asCaller = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: { user }, error: authError } = await asCaller.auth.getUser();
    if (authError || !user?.email) return Response.json({ error: 'Could not verify your session.' }, { status: 401 });

    const { changeOrderId } = await request.json();
    if (!changeOrderId) return Response.json({ error: 'Missing change order.' }, { status: 400 });

    const { data: co } = await asCaller.from('change_orders').select('*').eq('id', changeOrderId).maybeSingle();
    if (!co) return Response.json({ error: 'Change order not found.' }, { status: 404 });
    if (!co.approved_at) return Response.json({ error: 'This change order has not been approved.' }, { status: 409 });
    if (co.approval_email_sent_at) return Response.json({ success: true, already: true });

    const [{ data: job }, { data: money }, { data: changes }, { data: approval }, settings] = await Promise.all([
      asCaller.from('jobs').select('*').eq('id', co.job_id).maybeSingle(),
      asCaller.from('job_financials').select('contract_price').eq('job_id', co.job_id).maybeSingle(),
      asCaller.from('change_orders').select('*').eq('job_id', co.job_id),
      asCaller.from('change_order_approvals').select('*').eq('change_order_id', co.id).maybeSingle(),
      asCaller.rpc('app_settings_for_viewer').then(r => (r.error ? asCaller.from('app_settings').select('*').eq('id', 1).maybeSingle() : r)),
    ]);
    if (!job) return Response.json({ error: 'Job not found.' }, { status: 404 });

    // Claim the send first so two quick calls cannot both email.
    const admin = getAdminClient();
    const { data: claimed } = await admin.from('change_orders').update({ approval_email_sent_at: new Date().toISOString() }).eq('id', co.id).is('approval_email_sent_at', null).select('id');
    if (!claimed?.length) return Response.json({ success: true, already: true });

    try {
      const data = buildChangeOrder({ job, changeOrder: co, changeOrders: changes || [], contractPrice: money?.contract_price, settings: settings?.data || {}, approval });
      const bytes = await renderChangeOrderPdf(data);
      const { subject, html, text } = buildChangeOrderApprovedEmail({
        customerName: (approval?.typed_name || co.approved_by_name || '').split(' ')[0], amountLabel: signedMoney(data.amount),
        totalLabel: formatMoney(data.after), description: data.description, approvedLabel: data.approval?.atLabel || data.approvedLabel,
      });
      const filename = changeOrderPdfName(data);
      const { provider, messageId } = await sendMail({ to: user.email, subject, html, text, category: 'change_order_approved', jobId: job.id, attachmentBase64: Buffer.from(bytes).toString('base64'), attachmentFilename: filename });
      await logCommunication({ category: 'change_order_approved', toEmail: user.email, subject, jobId: job.id, sentBy: 'system (change order approval)', messageId, status: 'sent', provider });
    } catch (err) {
      await admin.from('change_orders').update({ approval_email_sent_at: null }).eq('id', co.id);
      throw err;
    }
    return Response.json({ success: true });
  } catch (err) {
    return Response.json({ error: err.message || 'The email could not be sent.' }, { status: 500 });
  }
}
