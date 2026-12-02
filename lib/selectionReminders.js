// Selection reminders: 2 days before decide_by and the morning of, at most 3 in all.
import { daysBetween } from './portalRelative.js';
export const MAX_SELECTION_REMINDERS = 3;

export function selectionReminderDue(sel, today) {
  if (!sel || !sel.sent_at || !sel.decide_by || sel.ordered_at) return false;
  if (sel.selected_option_id && sel.status === 'approved') return false;
  if ((sel.reminders_sent || 0) >= MAX_SELECTION_REMINDERS) return false;
  if (sel.last_reminder_on === today) return false;
  const left = daysBetween(today, sel.decide_by);
  return left === 2 || left === 0;
}
