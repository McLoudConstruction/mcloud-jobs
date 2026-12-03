// When a job counts as Completed (decision 38: punch list done and final invoice
// paid) and its warranty end date. Pure functions.
import { canComplete, warrantyEndDate } from './redesign/stages.js';
import { PUNCH_OPEN_STATUSES } from './punch.js';
import { isoDay } from './estimateModel.js';
import { completionState } from './billingPlan.js';

export const FINISHING_STAGES = ['completed', 'invoiced', 'paid'];

export function completionFacts(job, punchItems = [], completion = null) {
  return {
    punchListDone: !punchItems.some(p => p.job_id === job.id && (p.kind || 'punch') === 'punch' && PUNCH_OPEN_STATUSES.includes(p.status)),
    finalInvoicePaid: job.invoice_status === 'paid' || job.stage === 'paid' || completion === 'paid',
  };
}

export function completedRows({ jobs = [], punchItems = [], warranties = [], invoices = [] }) {
  const done = [];
  const waiting = [];
  for (const job of jobs) {
    if (!FINISHING_STAGES.includes(job.stage)) continue;
    const facts = completionFacts(job, punchItems, completionState(invoices.filter(i => i.job_id === job.id)));
    const warranty = warranties.find(w => w.job_id === job.id) || null;
    const finishedOn = job.completed_at ? isoDay(job.completed_at, job.timezone || 'America/Chicago') : null;
    const row = {
      job, warranty, finishedOn,
      warrantyEnd: warranty?.status === 'void' ? null : warrantyEndDate({ finishedOn, override: warranty?.end_date }),
      warrantySaved: !!warranty,
      missing: [!facts.punchListDone && 'Punch list', !facts.finalInvoicePaid && 'Final invoice'].filter(Boolean),
    };
    (canComplete(facts) ? done : waiting).push(row);
  }
  const newest = (a, b) => String(b.finishedOn || '').localeCompare(String(a.finishedOn || ''));
  return { done: done.sort(newest), waiting: waiting.sort(newest) };
}

// Saving an edited warranty end date. Returns what to write, or why not.
export function warrantyChange(row, endDate, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate || '')) return { error: 'Pick a date.' };
  const start = row.warranty?.start_date || row.finishedOn || (endDate < today ? endDate : today);
  if (endDate < start) return { error: 'The end date is before the warranty starts.' };
  return row.warranty
    ? { update: { end_date: endDate } }
    : { insert: { job_id: row.job.id, start_date: start, end_date: endDate } };
}

export function holdProblem({ reason, followUpOn }, today) {
  if (!String(reason || '').trim()) return 'Say why the job is on hold.';
  if (String(reason).trim().length > 500) return 'Keep the reason under 500 characters.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(followUpOn || '')) return 'Pick a follow up date.';
  if (followUpOn < today) return 'Pick a follow up date from today on.';
  return '';
}
