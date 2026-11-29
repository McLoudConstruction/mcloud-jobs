import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'crypto';
import { getAdminClient } from '../../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

const LINK_DAYS = 30;
const fail = (error, status) => Response.json({ error }, { status });

// POST { jobId, proposalId?, revoke? } by the signed in customer (or staff).
// Returns the family link for that estimate, creating one if needed. A family
// link can only be read and commented on.
export async function POST(request) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return fail('Server not configured.', 500);
    const accessToken = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!accessToken) return fail('Not signed in.', 401);
    const asCaller = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
    const { data: { user }, error } = await asCaller.auth.getUser(accessToken);
    if (error || !user) return fail('Please sign in again.', 401);

    const { jobId, proposalId = null, revoke = false } = await request.json();
    if (!jobId) return fail('Missing project.', 400);
    if (user.app_metadata?.role !== 'admin') {
      const { data: allowed } = await asCaller.rpc('has_job_portal_access', { target_job_id: jobId });
      if (allowed !== true) return fail('You do not have access to this project.', 403);
    }

    const admin = getAdminClient();
    if (proposalId) {
      const { data: proposal } = await admin.from('proposals').select('id, sent_at').eq('id', proposalId).eq('job_id', jobId).maybeSingle();
      if (!proposal?.sent_at) return fail('That estimate cannot be shared yet.', 403);
    }
    const target = query => {
      const q = query.eq('job_id', jobId).eq('kind', 'family');
      return proposalId ? q.eq('proposal_id', proposalId) : q.is('proposal_id', null);
    };

    if (revoke) {
      const { error: failed } = await target(admin.from('share_links').update({ revoked_at: new Date().toISOString() }).is('revoked_at', null));
      if (failed) throw new Error(failed.message);
      return Response.json({ revoked: true });
    }

    const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
    const respond = link => Response.json({ url: `${origin}/p/${link.token}`, expiresAt: link.expires_at });
    const { data: existing, error: readError } = await target(admin.from('share_links').select('*').is('revoked_at', null).gt('expires_at', new Date().toISOString()))
      .order('created_at', { ascending: false }).limit(1);
    if (readError) throw new Error(readError.message);
    if (existing?.[0]) return respond(existing[0]);

    const { data: created, error: insertError } = await admin.from('share_links').insert({
      token: randomBytes(24).toString('base64url'),
      kind: 'family',
      job_id: jobId,
      proposal_id: proposalId,
      expires_at: new Date(Date.now() + LINK_DAYS * 86400000).toISOString(),
      created_by: user.email,
    }).select('*').single();
    if (insertError) throw new Error(insertError.message);
    return respond(created);
  } catch {
    return fail('The link could not be made. Please try again.', 500);
  }
}
