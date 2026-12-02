// How a job is named on screen: the customer's last name and project number.
import { customerLastName } from '../../lib/constants';

export function jobName(job, t) {
  if (!job) return t('jobUnknown');
  const number = job.project_number ? t('projectNo', { n: job.project_number }) : null;
  // A business or church is named in full; a household by last name.
  const who = /commercial/i.test(job.job_type || '') ? job.customer_name : customerLastName(job);
  return [who || null, number].filter(Boolean).join(' · ') || job.project_address || t('jobUnknown');
}

export function jobLine(job, t) {
  if (!job) return '';
  return [jobName(job, t), job.project_address ? job.project_address.split(',')[0] : null].filter(Boolean).join(' · ');
}

export const directionsUrl = address => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
