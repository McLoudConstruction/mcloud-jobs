import { getAdminClient } from '../../../../../../lib/supabaseAdmin';
import { readShareLink } from '../../../../../../lib/shareAccess';
import { cleanEvents } from '../../../../../../lib/engagement';

export const dynamic = 'force-dynamic';

const HOURLY_LIMIT = 300;

// Records viewing from a no-login link. Always answers quietly: tracking must
// never get in a visitor's way.
export async function POST(request, { params }) {
  const done = () => new Response(null, { status: 204 });
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return done();
    const admin = getAdminClient();
    const link = await readShareLink(admin, params?.token, ['proposal', 'family']);
    if (!link) return done();
    const events = cleanEvents((await request.json().catch(() => ({}))).events);
    if (!events.length) return done();
    const since = new Date(Date.now() - 3600000).toISOString();
    const { count } = await admin.from('estimate_engagement_events').select('id', { count: 'exact', head: true }).eq('share_link_id', link.id).gte('created_at', since);
    if ((count || 0) >= HOURLY_LIMIT) return done();
    await admin.from('estimate_engagement_events').insert(events.map(e => ({
      ...e,
      job_id: link.job_id,
      proposal_id: link.proposal_id,
      share_link_id: link.id,
      viewer: link.kind === 'family' ? 'family' : 'link',
    })));
    return done();
  } catch {
    return done();
  }
}
