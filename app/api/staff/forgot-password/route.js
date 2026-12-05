import { createClient } from '@supabase/supabase-js';
import { buildStaffResetEmail } from '../../../../lib/emailTemplates';
import { isBotLogin } from '../../../../lib/botLogin';
import { logCommunication } from '../../../../lib/logCommunication';
import { sendMail } from '../../../../lib/sendMail';
import { tooManyLinks } from '../../../../lib/magicLinkLimit';

// "Forgot password?" on the staff sign in page. Open to anyone, so it only
// mails addresses on the staff list and answers the same way for every address.
// Sent through our own mail route rather than Supabase's built in mailer.
const CATEGORY = 'staff_password_reset';

export async function POST(request) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return Response.json({ error: 'Server not configured (missing SUPABASE_SERVICE_ROLE_KEY).' }, { status: 500 });
    }
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) return Response.json({ error: 'Type your email first.' }, { status: 400 });

    const service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const pattern = email.replace(/[\\%_]/g, '\\$&');
    const { data: rows, error: staffError } = await service.from('staff_users').select('full_name, status').ilike('email', pattern).limit(1);
    if (staffError) throw staffError;
    const staff = rows?.[0];
    if (!staff || !['active', 'invited'].includes(staff.status) || isBotLogin(email) || await tooManyLinks(service, email, { category: CATEGORY })) {
      return Response.json({ success: true });
    }

    const { data: link, error: linkError } = await service.auth.admin.generateLink({ type: 'recovery', email });
    if (linkError) throw linkError;
    // Our own address with the one time token, never one taken from the request.
    const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://jobs.mcloudconstruction.com';
    const actionLink = `${site}/login/reset?token=${encodeURIComponent(link.properties.hashed_token)}`;
    const { subject, html, text } = buildStaffResetEmail({ fullName: staff.full_name, actionLink });
    try {
      const { provider, messageId } = await sendMail({ to: email, subject, html, text, sensitive: true, category: CATEGORY });
      await logCommunication({ category: CATEGORY, toEmail: email, subject, status: 'sent', provider, messageId });
    } catch (sendErr) {
      await logCommunication({ category: CATEGORY, toEmail: email, subject, status: 'failed', errorMessage: sendErr.message, provider: 'unknown' });
      throw sendErr;
    }
    return Response.json({ success: true });
  } catch (err) {
    console.error('Staff password reset failed:', err.message);
    return Response.json({ error: 'Could not send the reset link. Try again shortly.' }, { status: 500 });
  }
}
