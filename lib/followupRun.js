// Which follow up, if any, an estimate is due (decisions 26 and 28). Pure
// functions on top of lib/redesign/followups.js.
import { nextFollowup, followupSchedule, estimateWindow, addDays, LINK_CLOSES_AFTER_DAYS } from './redesign/followups.js';
import { isoDay, validUntil, isSigned } from './estimateModel.js';
import { isSentOutside } from './outsideContract.js';

const dayNumber = d => Date.parse(`${d}T00:00:00Z`) / 86400000;

// The new schedule covers estimates sent since it was switched on. Anything
// sent earlier keeps the older reminders.
export function usesSchedule(job, settings) {
  if (!settings?.feature_followup_schedule || !settings.followup_schedule_since || !job?.proposal_sent_at || isSentOutside(job)) return false;
  return isoDay(job.proposal_sent_at, job.timezone || undefined) >= settings.followup_schedule_since;
}

export function sendWindow(job, settings, now = new Date()) {
  const zone = job.timezone || undefined;
  const sentOn = isoDay(job.proposal_sent_at, zone);
  const today = isoDay(now.toISOString(), zone);
  const until = validUntil(job, settings || {}, null, now);
  const validDays = dayNumber(until) - dayNumber(sentOn);
  if (validDays < 1) return { sentOn, today, validDays: 0, validThrough: until, viewableThrough: addDays(sentOn, LINK_CLOSES_AFTER_DAYS), state: today <= until ? 'open' : 'expired' };
  const w = estimateWindow({ sentOn, validDays, today });
  return { sentOn, today, validDays, validThrough: w.validThrough, viewableThrough: w.viewableThrough, state: w.state };
}

const sameSend = (state, sentOn) => (state && state.sent_on === sentOn ? state.days || [] : []);

// responded: the customer has done anything since the estimate was sent.
export function planFollowup({ job, settings, state, responded = false, now = new Date() }) {
  const window = sendWindow(job, settings, now);
  const done = sameSend(state, window.sentOn);
  if (!window.validDays) return { ...window, send: null, stopped: 'expired', days: done };
  const next = nextFollowup({
    sentOn: window.sentOn, validDays: window.validDays, today: window.today, sentDays: done,
    respondedOn: responded ? window.today : null,
    signedOn: isSigned(job) || job.estimate_groups_submitted_at ? window.today : null,
    paused: !!state?.paused,
  });
  // Skipped days are recorded too, so they are never sent later.
  const days = next.send ? [...new Set([...done, ...next.skip, next.send.day])].sort((a, b) => a - b) : done;
  return { ...window, send: next.send, stopped: next.stopped, days };
}

// Each scheduled day with what happened to it, for the staff panel.
export function followupList({ job, settings, state, now = new Date() }) {
  const window = sendWindow(job, settings, now);
  if (!window.validDays) return [];
  const done = new Set(sameSend(state, window.sentOn));
  return followupSchedule({ sentOn: window.sentOn, validDays: window.validDays })
    .map(f => ({ ...f, status: done.has(f.day) ? 'done' : f.dueOn < window.today ? 'passed' : 'upcoming' }));
}

// When a no login estimate link stops working: 90 days after sending (longer if
// the estimate is valid longer). Sharing again after that gives 30 more days.
export function estimateLinkExpiry({ sentAt, validDays = 30, now = new Date() }) {
  const from = sentAt ? new Date(sentAt) : now;
  const end = new Date(from.getTime() + Math.max(LINK_CLOSES_AFTER_DAYS, Number(validDays) || 0) * 86400000);
  return end > now ? end : new Date(now.getTime() + 30 * 86400000);
}
