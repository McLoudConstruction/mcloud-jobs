// Walkthroughs and site visits booked from a job. Pure.
export const VISIT_TYPES = ['bid_walk', 'site_visit', 'preconstruction_walk', 'progress_walk', 'final_walk'];

export function visitPayload({ jobId, type, date, time, share, userId }) {
  return {
    job_id: jobId,
    event_type: type,
    event_date: date,
    event_time: time || null,
    description: null,
    // The person booking it is going.
    assigned_staff_ids: userId ? [userId] : [],
    // Only sent when on, so booking works before migration 160 adds the column.
    ...(share ? { show_to_customer: true } : {}),
  };
}

const order = (a, b) => `${a.event_date} ${a.event_time || ''}`.localeCompare(`${b.event_date} ${b.event_time || ''}`);

// Coming up soonest first, then the three most recent that have passed.
export function splitVisits(visits, today) {
  return {
    upcoming: visits.filter(v => v.event_date >= today).sort(order),
    past: visits.filter(v => v.event_date < today).sort(order).reverse().slice(0, 3),
  };
}

export function visitWhen(visit) {
  const day = new Date(`${visit.event_date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  if (!visit.event_time) return day;
  const [h, m] = visit.event_time.split(':').map(Number);
  return `${day} at ${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
