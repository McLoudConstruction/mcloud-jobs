import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'crypto';
import { getAdminClient } from '../../../../lib/supabaseAdmin';
import { sendMail } from '../../../../lib/sendMail';
import { logCommunication } from '../../../../lib/logCommunication';
import { buildFamilyShareEmail } from '../../../../lib/emailTemplates';

export const dynamic = 'force-dynamic';

const LINK_DAYS = 30;
// Family emails a project can send in 24 hours, so the form cannot be used to
// send mail in bulk from our address.
const DAILY_EMAILS = 10;
const CATEGORY = 'family_share';
const ONE_ADDRESS = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/;
const fail = (error, status) => Response.json({ error }, { status });

// Returns a failure Response, or nothing once the email has gone out.
async function emailLink(admin, { to, url, jobId, user, expiresAt }) {
  const { count, error } = await admin.from('communications_log').select('id', { count: 'exact', head: true })
    .eq('job_id', jobId).eq('category', CATEGORY).gt('sent_at', new Date(Date.now() - 86400000).toISOString());
  if (error) return fail('The email could not be sent. You can still copy the link.', 500);
  if (count >= DAILY_EMAILS) return fail('The daily limit for family emails has been reached. You can still copy the link.', 429);

  const { data: job } = await admin.from('jobs').select('customer_name').eq('id', jobId).maybeSingle();
  const isStaff = user.app_metadata?.role === 'admin';
  const mail = buildFamilyShareEmail({
    senderName: job?.customer_name,
    url,
    expiresLabel: new Date(expiresAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' }),
  });
  const log = { category: CATEGORY, toEmail: to, subject: mail.subject, jobId, sentBy: user.email };
  try {
    // A reply from the family member goes to the homeowner who sent it.
    const { provider, subject, messageId } = await sendMail({ to, ...mail, jobId, category: CATEGORY, replyTo: isStaff ? undefined : user.email });
    await logCommunication({ ...log, subject, provider, messageId });
  } catch (err) {
    await logCommunication({ ...log, status: 'failed', errorMessage: err.message });
    return fail('The email could not be sent. You can still copy the link.', 502);
  }
  return null;
}

// POST { jobId, proposalId?, revoke?, email? } by the signed in customer (or staff).
// Returns the family link for that estimate, creating one if needed. A family
// link can only be read and commented on. With email, that same link is also
// sent to the address given.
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

    const { jobId, proposalId = null, revoke = false, email = null } = await request.json();
    const to = typeof email === 'string' ? email.trim() : '';
    if (email !== null && (to.length > 254 || !ONE_ADDRESS.test(to))) return fail('Enter one email address, like name@example.com.', 400);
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
    const respond = async link => {
      const url = `${origin}/p/${link.token}`;
      if (!to) return Response.json({ url, expiresAt: link.expires_at });
      const failed = await emailLink(admin, { to, url, jobId, user, expiresAt: link.expires_at });
      return failed || Response.json({ url, expiresAt: link.expires_at, sentTo: to });
    };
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
