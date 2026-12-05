import { getAdminClient } from '../../../../lib/supabaseAdmin';
import { sendSecurityAlerts } from '../../../../lib/securityAlerts';
import { sendMail } from '../../../../lib/sendMail';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Called by the database when it records a security change. It takes no input
// and only sends what the database already holds, so it needs no sign in, and it
// says nothing about what it found.
export async function POST() {
  try {
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) await sendSecurityAlerts(getAdminClient(), sendMail);
  } catch (err) {
    console.error('Security alerts failed:', err.message);
  }
  return Response.json({ ok: true });
}
