// Putting a job on the calendar by date alone, with no trade breakdown. Pure.
import { recomputeSequentialDates } from './scheduleDates.js';

const isWeekend = day => [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());

// The one schedule item for the work. A weekend start is kept as picked.
export function quickPhase({ jobId, label, start, days = 1, weekends = false, workLocation }) {
  const [dated] = recomputeSequentialDates([{
    label: String(label || '').trim() || 'Project work',
    duration_days: Math.max(1, Math.round(Number(days)) || 1),
    allow_weekend_work: !!weekends || isWeekend(start),
    preferred_start_day: null,
  }], start);
  return {
    job_id: jobId, status: 'published', phase_key: 'custom', trade: null, source: 'manual', needs_review: false, sort_order: 0,
    label: dated.label, duration_days: dated.duration_days, start_date: dated.start_date, end_date: dated.end_date,
    preferred_start_day: null, allow_weekend_work: dated.allow_weekend_work, work_location: workLocation || 'indoor',
  };
}

// First start and last finish of the published items, or null when there are none.
export function phaseSpan(phases = []) {
  const live = phases.filter(p => p.status !== 'draft' && p.start_date && p.end_date);
  if (!live.length) return null;
  return {
    scheduled_start_date: live.reduce((m, p) => (p.start_date < m ? p.start_date : m), live[0].start_date),
    scheduled_end_date: live.reduce((m, p) => (p.end_date > m ? p.end_date : m), live[0].end_date),
  };
}

// What changes on the job when it is put on the calendar. An approved job
// becomes Scheduled, the same as typing a start date on the project overview.
export function jobDatePatch(job, span) {
  return { ...span, ...(job?.stage === 'approved' ? { stage: 'scheduled' } : {}) };
}
