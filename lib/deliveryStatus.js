// The status shown for one line of the Communications Log.
const LABELS = {
  sent: ['Sent', 'wait'], delayed: ['Delayed', 'wait'], delivered: ['Delivered', 'good'],
  bounced: ['Bounced', 'bad'], failed: ['Failed', 'bad'], suppressed: ['Blocked', 'bad'], complained: ['Marked spam', 'bad'],
};
const ESTIMATE_CATEGORIES = ['proposal', 'proposal_followup', 'estimate_expiring'];

export function statusFor(row, delivery) {
  if (row.status !== 'sent') return { label: 'Failed', tone: 'bad', detail: row.error_message || null };
  const [label, tone] = LABELS[delivery?.status] || ['Sent', 'good'];
  return { label, tone, detail: delivery?.detail || null };
}

// The first time the customer opened an estimate after this email went out.
export function viewedAfter(row, opens) {
  if (row.status !== 'sent' || !row.job_id || !ESTIMATE_CATEGORIES.includes(row.category)) return null;
  let first = null;
  for (const o of opens) {
    if (o.job_id === row.job_id && new Date(o.created_at) >= new Date(row.sent_at) && (!first || new Date(o.created_at) < new Date(first))) first = o.created_at;
  }
  return first;
}
