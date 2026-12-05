import { randomUUID } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { botLoginFor, isBotLogin } from '../../../../lib/botLogin';
import { prepareStaffLogin } from '../../../../lib/staffAccounts';
import { buildStaffInviteEmail } from '../../../../lib/emailTemplates';
import { ROLES, ROLE_LABELS } from '../../../../lib/permissions';
import { logCommunication } from '../../../../lib/logCommunication';
import { sendMail } from '../../../../lib/sendMail';

function serviceClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function callerClient(accessToken) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

export async function POST(request) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return Response.json({ error: 'Server not configured (missing SUPABASE_SERVICE_ROLE_KEY).' }, { status: 500 });
    }

    const { accessToken, email: givenEmail, fullName, role, method, tempPassword, confirmExisting } = await request.json();
    const isBot = method === 'bot';
    const email = isBot ? botLoginFor(fullName) : givenEmail?.trim().toLowerCase();
    if (!accessToken || !email || !fullName || !role || !method) {
      return Response.json({ error: 'Missing required fields.' }, { status: 400 });
    }
    if (!ROLES.includes(role)) {
      return Response.json({ error: 'Not a valid role.' }, { status: 400 });
    }
    if (!['email_invite', 'temp_password', 'bot'].includes(method)) {
      return Response.json({ error: 'Not a valid setup method.' }, { status: 400 });
    }
    if (method !== 'email_invite' && (!tempPassword || tempPassword.length < 6)) {
      return Response.json({ error: 'Password needs to be at least 6 characters.' }, { status: 400 });
    }
    if (isBot && role === 'owner') {
      return Response.json({ error: 'A bot cannot be an Owner.' }, { status: 400 });
    }
    if (!isBot && isBotLogin(email)) {
      return Response.json({ error: 'That address is reserved for bot accounts.' }, { status: 400 });
    }

    const asCaller = callerClient(accessToken);
    const { data: { user: caller }, error: callerError } = await asCaller.auth.getUser();
    if (callerError || !caller) {
      return Response.json({ error: 'Could not verify your session — try signing in again.' }, { status: 401 });
    }

    const service = serviceClient();

    const { data: callerRow } = await service.from('staff_users').select('role, status').eq('id', caller.id).maybeSingle();
    if (!callerRow || callerRow.role !== 'owner' || callerRow.status !== 'active') {
      return Response.json({ error: 'Only an Owner can add staff accounts.' }, { status: 403 });
    }

    const redirectTo = `${process.env.NEXT_PUBLIC_SITE_URL || 'https://jobs.mcloudconstruction.com'}/login`;
    // A bot is set up like a temporary password account: active at once.
    const setupMethod = isBot ? 'temp_password' : method;
    const login = await prepareStaffLogin(service, {
      email,
      fullName,
      method: setupMethod,
      tempPassword,
      redirectTo,
      confirmExisting: confirmExisting === true,
      randomPassword: `${randomUUID()}Aa1!`,
    });
    if (!login.ok) {
      return Response.json({ error: login.error, needsConfirm: login.needsConfirm || false }, { status: login.status });
    }
    const { userId } = login;

    // The staff record is saved before the email goes out, so a mail failure
    // leaves a visible account with a Resend invite button rather than a
    // hidden login.
    const { error: insertError } = await service.from('staff_users').insert({
      id: userId,
      email,
      full_name: fullName,
      role,
      status: setupMethod === 'temp_password' ? 'active' : 'invited',
      invited_by: caller.id,
    });
    if (insertError) {
      // Only remove a login this request created. An existing one stays.
      if (login.isNew) await service.auth.admin.deleteUser(userId);
      return Response.json({ error: `Could not save the staff record: ${insertError.message}` }, { status: 500 });
    }

    if (method === 'email_invite') {
      // Invite emails go out through sendMail() — Resend when configured,
      // SMTP as a fallback — rather than Supabase's rate-limited built-in
      // mailer or a hand-rolled SMTP-only send. Same reasoning as the
      // customer portal invite route.
      const { subject, html, text } = buildStaffInviteEmail({
        fullName,
        roleLabel: ROLE_LABELS[role],
        actionLink: login.actionLink,
      });
      try {
        const { provider, messageId } = await sendMail({ to: email, subject, html, text, sentBy: caller.email, sensitive: true, category: 'staff_invite' });
        await logCommunication({ category: 'staff_invite', toEmail: email, subject, sentBy: caller.email, status: 'sent', provider, messageId });
      } catch (sendErr) {
        await logCommunication({ category: 'staff_invite', toEmail: email, subject, sentBy: caller.email, status: 'failed', errorMessage: sendErr.message, provider: 'unknown' });
        return Response.json({ success: true, userId, warning: `Account added, but the invite email failed: ${sendErr.message}. Use Resend invite to try again.` });
      }
    }

    return Response.json({ success: true, userId, email });
  } catch (err) {
    return Response.json({ error: err.message || 'Failed to add staff account.' }, { status: 500 });
  }
}
