// What a new subcontractor still owes, and when to remind them (migration 218).
// The database decides each document's status; this only decides the follow up.

export const FOLLOWUP_DAYS = [3, 7, 14];
export const STALL_DAY = 17;
export const AGENT_TYPES = ['coi_gl', 'coi_wc', 'coi_auto'];
const OWED = ['missing', 'rejected', 'expired', 'insufficient'];

export const ITEM_ASKS = {
  w9: 'A completed W-9',
  coi_gl: 'General Liability certificate of insurance',
  coi_wc: "Workers' Comp certificate of insurance",
  coi_auto: 'Auto certificate of insurance',
  license: 'Your trade license',
  agreement: 'Your signature on the subcontractor agreement',
  other: 'Any other document we asked for',
};

export const itemAsk = key => ITEM_ASKS[key] || 'A required document';

// Anything waiting on the office to review is not the sub's to chase.
// `skip` holds certificates the sub claims to be exempt from.
export function owedItems(summary, skip = []) {
  return (summary?.required || []).filter(r => OWED.includes(r.status) && !skip.includes(r.doc_type)).map(r => r.doc_type);
}

export function daysSince(from, now) {
  return Math.floor((new Date(now).getTime() - new Date(from).getTime()) / 86400000);
}

// { type: 'remind', stage, items } | { type: 'stall', items } | null.
// A missed day is not repeated: only the latest stage reached is sent.
export function planOnboardingFollowup(row, summary, now = new Date(), skip = []) {
  if (!row || row.completed_at || row.stalled_at) return null;
  const items = owedItems(summary, skip);
  if (!items.length) return null;
  const days = daysSince(row.started_at, now);
  const reached = FOLLOWUP_DAYS.filter(d => days >= d).length;
  if (days >= STALL_DAY && row.reminder_stage >= FOLLOWUP_DAYS.length) return { type: 'stall', items };
  if (reached > (row.reminder_stage || 0)) return { type: 'remind', stage: reached, items };
  return null;
}
