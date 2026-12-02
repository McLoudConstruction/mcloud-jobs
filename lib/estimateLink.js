// The no login link that goes in estimate emails. Server only.
import { randomBytes } from 'crypto';
import { estimateLinkExpiry } from './followupRun';

// The newest working estimate link for a job, making one if the job never had
// one. null when every link was turned off or has run out, so a link staff
// switched off is never quietly reopened by a reminder.
export async function reminderEstimateLink(admin, { job, settings, siteUrl, now = new Date() }) {
  const { data: links, error } = await admin.from('share_links').select('*')
    .eq('job_id', job.id).eq('kind', 'proposal').order('created_at', { ascending: false });
  if (error) return null;
  const live = (links || []).find(l => !l.revoked_at && new Date(l.expires_at) > now);
  if (live) return `${siteUrl}/p/${live.token}`;
  if (links?.length) return null;
  const expiresAt = estimateLinkExpiry({ sentAt: job.proposal_sent_at, validDays: job.estimate_valid_days || settings?.default_estimate_valid_days, now });
  const { data: made, error: failed } = await admin.from('share_links').insert({
    token: randomBytes(24).toString('base64url'), kind: 'proposal', job_id: job.id, proposal_id: null, folder: null,
    expires_at: expiresAt.toISOString(), created_by: 'system (reminder)',
  }).select('token').single();
  return failed ? null : `${siteUrl}/p/${made.token}`;
}
