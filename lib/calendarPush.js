// What a job looks like when it is pushed to Google or Microsoft. Pure.
import { jobAddress } from './jobMap.js';

// The project address, as saved on the job. Empty when there is none.
export const pushLocation = job => (job ? jobAddress(job) : '');

// The start of a one day job that has a time on its schedule: the earliest
// published item that day. null keeps the job as an all day entry, which is
// also the case for jobs that run over several days.
export function jobStartTime(job, phases = []) {
  const day = job?.scheduled_start_date;
  if (!day || (job.scheduled_end_date && job.scheduled_end_date !== day)) return null;
  const times = phases
    .filter(p => p.job_id === job.id && p.status === 'published' && p.start_time && p.start_date <= day && p.end_date >= day)
    .map(p => p.start_time)
    .sort();
  return times[0] || null;
}
