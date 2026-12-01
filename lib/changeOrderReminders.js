// Follow ups for a required (mandatory) change order the customer has not
// approved yet. Work may be stopped until it is, so these keep coming until
// it is approved. Plain functions so the cadence is easy to test.
import { isPendingChange } from './billing.js';

// Days to wait before reminder number N (0 based). The last entry repeats.
export const REMINDER_GAPS = { normal: [1, 1, 2, 3], stopped: [1, 1, 1, 2] };
export const MAX_REMINDERS = 12;
// Staff get a heads up at these reminder counts.
export const STAFF_ALERT_AT = [3, 6, 10];

const DAY = 24 * 60 * 60 * 1000;

export function reminderGap(co, sentCount = co?.approval_reminders_sent || 0) {
  const gaps = co?.work_stopped ? REMINDER_GAPS.stopped : REMINDER_GAPS.normal;
  return gaps[Math.min(sentCount, gaps.length - 1)];
}

export function isReminderDue(co, now = new Date()) {
  if (!co?.is_mandatory || !isPendingChange(co)) return false;
  const count = co.approval_reminders_sent || 0;
  if (count >= MAX_REMINDERS) return false;
  const from = Date.parse(co.approval_last_reminder_at || co.sent_at);
  if (!Number.isFinite(from)) return false;
  // Two hours of slack so a daily cron that runs a little early still counts.
  return now.getTime() - from >= reminderGap(co, count) * DAY - 2 * 60 * 60 * 1000;
}

export const shouldAlertStaff = nextCount => STAFF_ALERT_AT.includes(nextCount);
