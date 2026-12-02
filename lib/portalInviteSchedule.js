// When the portal invite goes out after a customer signs: 8 a.m. the next
// calendar day in the business timezone. Pure functions.
import { zonedToUtc, localParts, DEFAULT_TZ } from './consultSlots.js';

export const INVITE_TIME = '08:00';

export function nextMorning(now = new Date(), tz = DEFAULT_TZ) {
  const [y, m, d] = localParts(now, tz).date.split('-').map(Number);
  const tomorrow = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return zonedToUtc(tomorrow, INVITE_TIME, tz);
}

// "8 a.m. on Thursday, December 3"
export function inviteWhenLabel(at, tz = DEFAULT_TZ) {
  const day = new Date(at).toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' });
  return `8 a.m. on ${day}`;
}

// A queued invite needs no send if the person already has an account, or was
// invited by hand after it was queued.
export function inviteHandled(account, queuedAt) {
  if (!account) return false;
  if (account.activated_at) return true;
  return !!account.invited_at && new Date(account.invited_at) > new Date(queuedAt);
}
