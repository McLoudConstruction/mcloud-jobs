// Warranty line and issue helpers. Factual status only; no warranty-ending email.
import { daysBetween } from './portalRelative.js';

export const ISSUE_LABEL = {
  open: 'Received', in_progress: 'Being worked on', resolved: 'Fixed, please confirm', verified: 'Confirmed fixed', declined: 'Not covered',
};
export const URGENCY = [
  { key: 'whenever', label: 'Whenever you can get to it' },
  { key: 'soon', label: 'Within a couple of weeks' },
  { key: 'urgent', label: 'As soon as possible (water, safety, or it is stopping us from using the room)' },
];

export function warrantyLine(w, today) {
  if (!w) return 'Warranty starts when your project is finished.';
  const left = daysBetween(today, w.end_date);
  if (w.status !== 'active' || left < 0) return 'Warranty ended. Still here if you need us.';
  if (left > 45) return `Warranty · ${Math.round(left / 30)} months left`;
  if (left > 0) return `Warranty · ${left} day${left === 1 ? '' : 's'} left`;
  return 'Warranty · last day';
}
export const isCovered = (w, today) => !!w && w.status === 'active' && daysBetween(today, w.end_date) >= 0;

// Description text for the claim, with how soon folded in (no extra column needed).
export function claimDescription(details, urgencyKey) {
  const u = URGENCY.find(x => x.key === urgencyKey) || URGENCY[0];
  return [details.trim(), `How soon: ${u.label}`].filter(Boolean).join('\n\n');
}
