import { getAdminClient } from '../../../../../../lib/supabaseAdmin';
import { readShareLink } from '../../../../../../lib/shareAccess';
import { sendMail } from '../../../../../../lib/sendMail';
import { logCommunication } from '../../../../../../lib/logCommunication';
import { issuePortalInvite } from '../../../../../../lib/portalInvite';
import { newCode, newPass, hashFor, codeEmail } from '../../../../../../lib/signCode';
import { isId, maskEmail } from '../../../../../../lib/signOnce';

export const dynamic = 'force-dynamic';

const MAX_BODY = 1500000; // a drawn signature plus the document that was on screen
const fail = (message, status = 400) => Response.json({ error: message }, { status });

// Messages raised by the database are written for the customer. Anything else
// stays in the server log.
function fromDatabase(error) {
  if (error.code === 'P0001') return fail(error.message);
  console.error('sign route:', error.message);
  return fail('Something went wrong. Please try again, or contact us.', 500);
}

// Signing from the no login link. Every step is checked again in the database.
export async function POST(request, { params }) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return fail('Server not configured.', 500);
    const token = params?.token;
    const admin = getAdminClient();
    const link = await readShareLink(admin, token, ['proposal']);
    if (!link) return fail('This link cannot be used to sign.', 404);

    const raw = await request.text();
    if (raw.length > MAX_BODY) return fail('That is too large to save.', 413);
    const body = JSON.parse(raw || '{}');

    if (body.action === 'code') {
      const code = newCode();
      const { data, error } = await admin.rpc('link_new_code', { token_in: token, code_hash_in: hashFor(token, code) });
      if (error) return fromDatabase(error);
      if (data.error) return fail(data.error);
      const mail = codeEmail(code);
      try {
        const sent = await sendMail({ to: data.email, ...mail, jobId: data.job_id, sensitive: true, category: 'sign_code' });
        await logCommunication({ category: 'sign_code', toEmail: data.email, subject: sent.subject || mail.subject, jobId: data.job_id, status: 'sent', provider: sent.provider });
      } catch (err) {
        await logCommunication({ category: 'sign_code', toEmail: data.email, subject: mail.subject, jobId: data.job_id, status: 'failed', errorMessage: err.message });
        return fail('We could not send the code. Please try again, or contact us.', 502);
      }
      return Response.json({ sentTo: maskEmail(data.email) });
    }

    if (body.action === 'check') {
      const code = String(body.code || '').replace(/\D/g, '');
      if (code.length !== 6) return fail('Enter the 6 digit code.');
      const pass = newPass();
      const { data, error } = await admin.rpc('link_check_code', { token_in: token, code_hash_in: hashFor(token, code), pass_hash_in: hashFor(token, pass) });
      if (error) return fromDatabase(error);
      if (data.error) return fail(data.error);
      return Response.json({ pass });
    }

    if (body.action !== 'preview' && body.action !== 'sign') return fail('Unknown request.');
    if (!body.pass) return fail('Please confirm your email again.', 401);
    const picks = {
      choice_id: isId(body.choiceId) ? body.choiceId : null,
      option_ids: Array.isArray(body.optionIds) ? body.optionIds.filter(isId) : null,
    };
    const base = { token_in: token, pass_hash_in: hashFor(token, body.pass) };

    if (body.action === 'preview') {
      const { data, error } = await admin.rpc('link_preview_contract', { ...base, ...picks });
      if (error) return fromDatabase(error);
      return Response.json({ preview: data });
    }

    const signerHeaders = {};
    ['x-forwarded-for', 'x-real-ip', 'user-agent'].forEach(name => {
      const value = request.headers.get(name);
      if (value) signerHeaders[name] = value.slice(0, 500);
    });
    const { data, error } = await admin.rpc('link_sign_contract', {
      ...base, ...picks, signature_payload: body.signature || null, expected_digest: body.digest || '',
      document_in: body.document || null, signer_headers: signerHeaders,
    });
    if (error) return fromDatabase(error);

    // The signature is saved. A failed invite must not look like a failed signing.
    let invite = { success: false };
    try {
      invite = await issuePortalInvite({ email: data.signer_email, customerName: data.signer_name, jobId: data.job_id });
    } catch (err) { console.error('sign route invite:', err.message); }
    if (!invite.success) {
      await admin.from('notifications').insert({ job_id: data.job_id, message: 'The contract was signed, but the portal invite did not send. Send it from the contact.' }).then(() => {}, () => {});
    }
    return Response.json({
      ok: true, jobId: data.job_id, total: data.total, depositDue: !!data.deposit_invoice_id,
      invite: invite.alreadyActivated ? 'active' : invite.success ? 'sent' : 'failed',
    });
  } catch (err) {
    console.error('sign route:', err.message);
    return fail('Something went wrong. Please try again, or contact us.', 500);
  }
}
