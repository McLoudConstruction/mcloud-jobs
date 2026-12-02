import { createClient } from '@supabase/supabase-js';
import { checkTeammatePasswordTarget } from '../../../../lib/sub/teamPassword';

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
      return Response.json({ error: 'Server not configured.' }, { status: 500 });
    }

    const { accessToken, targetEmail, newPassword } = await request.json();
    if (!accessToken || !targetEmail || !newPassword) {
      return Response.json({ error: 'Missing required fields.' }, { status: 400 });
    }
    if (newPassword.length < 6) {
      return Response.json({ error: 'Password needs to be at least 6 characters.' }, { status: 400 });
    }

    // Confirm the caller is who they say they are.
    const asCaller = callerClient(accessToken);
    const { data: { user: caller }, error: callerError } = await asCaller.auth.getUser();
    if (callerError || !caller?.email) {
      return Response.json({ error: 'Could not verify your session — try signing in again.' }, { status: 401 });
    }

    const service = serviceClient();

    // The caller must run a company the target belongs to, and the target
    // must not be a login used anywhere else. See lib/sub/teamPassword.js.
    const check = await checkTeammatePasswordTarget(service, { callerEmail: caller.email, targetEmail });
    if (!check.ok) return Response.json({ error: check.error }, { status: check.status });

    if (!check.userId) {
      // No auth account exists yet for this email, so create it with the
      // chosen password and an Owner/Manager can set a teammate up in one go.
      const { error: createError } = await service.auth.admin.createUser({
        email: check.email,
        password: newPassword,
        email_confirm: true,
      });
      if (createError) return Response.json({ error: createError.message }, { status: 500 });
      return Response.json({ ok: true, created: true });
    }

    const { error: updateError } = await service.auth.admin.updateUserById(check.userId, { password: newPassword });
    if (updateError) return Response.json({ error: updateError.message }, { status: 500 });

    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: err.message || 'Something went wrong.' }, { status: 500 });
  }
}
