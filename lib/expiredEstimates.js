// Tells staff when a sent estimate passes its valid date unsigned (decision 26).
// One notice for each valid date, only while the one signature switch is on.
import { validUntil, daysLeft, longDate, isSigned } from './estimateModel.js';
import { phaseForStage } from './constants.js';

// Older expiries are left alone, so switching this on does not flood anyone.
const LOOK_BACK_DAYS = 7;

export function expiryNotice(job, settings, now = new Date()) {
  if (!job?.proposal_sent_at || isSigned(job) || job.estimate_groups_submitted_at) return null;
  if (job.stage === 'lost' || phaseForStage(job.stage) !== 'opportunity') return null;
  const until = validUntil(job, settings || {}, null, now);
  const left = daysLeft(until, now);
  if (left === null || left >= 0 || left < -LOOK_BACK_DAYS) return null;
  return `The estimate for project #${job.project_number || ''} (${job.customer_name || 'customer'}) expired on ${longDate(until)}. It can be read but not signed. Confirm the price and send it again.`;
}

export async function flagExpiredEstimates(client, { settings, skip = new Set(), now = new Date() }) {
  if (!settings?.feature_sign_once) return 0;
  const { data: jobs, error } = await client.from('jobs').select('*').not('proposal_sent_at', 'is', null).is('contract_finalized_at', null);
  if (error) throw new Error(error.message);
  let sent = 0;
  for (const job of jobs || []) {
    if (skip.has(job.id)) continue;
    const message = expiryNotice(job, settings, now);
    if (!message) continue;
    const { data: already, error: readError } = await client.from('notifications').select('id').eq('job_id', job.id).eq('message', message).limit(1);
    if (readError) throw new Error(readError.message);
    if (already?.length) continue;
    const { error: failed } = await client.from('notifications').insert({ job_id: job.id, message });
    if (failed) throw new Error(failed.message);
    sent++;
  }
  return sent;
}
