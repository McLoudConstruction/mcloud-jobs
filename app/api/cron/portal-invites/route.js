import { getAdminClient } from '../../../../lib/supabaseAdmin';
import { isAllowedCron } from '../../../../lib/cronAuth';
import { sendDueInvites } from '../../../../lib/portalInviteQueue';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Second morning run. 14:00 UTC is 8 a.m. Central in winter; the daily
// automations run at 13:00 UTC covers 8 a.m. in summer.
export async function GET(request) {
  if (!isAllowedCron(request.headers, process.env.CRON_SECRET)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not configured.' }, { status: 500 });
  return Response.json(await sendDueInvites(getAdminClient()));
}
