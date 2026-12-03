// Who and where a calendar entry is for. Pure.
import { EVENT_TYPE_LABELS } from './constants.js';
import { jobAddress } from './jobMap.js';

const text = v => String(v || '').trim();

export function shortAddress(job) {
  const street = [text(job?.project_street), text(job?.project_unit)].filter(Boolean).join(' ');
  const city = text(job?.project_city);
  if (street && city) return [street, city, text(job.project_state)].filter(Boolean).join(', ');
  return job ? jobAddress(job) : '';
}

export const leadAddress = lead => text(lead?.address) || text(lead?.site_address);

// heading: "Walkthrough - John Doe". note: a description that says more than the type.
// An entry with no job or lead keeps its own description as the heading.
export function eventDetails(ev, job, lead) {
  const label = EVENT_TYPE_LABELS[ev.event_type] || String(ev.event_type || 'visit').replace(/_/g, ' ');
  const description = text(ev.description);
  const who = text(job?.customer_name) || text(job?.customer_contact) || text(lead?.contact_name) || text(lead?.company);
  const address = job ? shortAddress(job) : leadAddress(lead);
  if (!who) return { heading: description || label, address, note: '' };
  return { heading: `${label} - ${who}`, address, note: description.toLowerCase() === label.toLowerCase() ? '' : description };
}
