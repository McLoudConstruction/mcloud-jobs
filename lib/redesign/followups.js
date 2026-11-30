// Estimate validity and follow up timing (decisions 26 and 28). Pure functions.
// Dates are 'YYYY-MM-DD' calendar days in company time.
export const DEFAULT_VALID_DAYS = 30;
export const LINK_CLOSES_AFTER_DAYS = 90; // counted from the send date
export const FOLLOWUP_DAYS = [1, 3, 7, 14, 25];

const DAY = 86400000;
function toDay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  const t = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  if (!m || new Date(t).toISOString().slice(0, 10) !== value) throw new RangeError(`bad date ${value}`);
  return t / DAY;
}
const fromDay = (d) => new Date(d * DAY).toISOString().slice(0, 10);
export const addDays = (date, days) => fromDay(toDay(date) + days);

function validDaysOf(v) {
  const n = v === undefined || v === null || v === '' ? DEFAULT_VALID_DAYS : Number(v);
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`bad validity ${v}`);
  return n;
}

// open: can sign. expired: can view, signing off. closed: link closed.
export function estimateWindow({ sentOn, validDays, today }) {
  const valid = validDaysOf(validDays);
  const age = toDay(today) - toDay(sentOn);
  const closesAfter = Math.max(LINK_CLOSES_AFTER_DAYS, valid);
  const state = age <= valid ? 'open' : age <= closesAfter ? 'expired' : 'closed';
  return {
    state,
    validThrough: addDays(sentOn, valid),
    viewableThrough: addDays(sentOn, closesAfter),
    canView: state !== 'closed',
    canSign: state === 'open',
    flagStaff: state !== 'open',
  };
}

// Days 1, 3, 7, 14, 25 at 30 day validity. For other lengths the last one lands
// 5 days before expiry (proposed, awaiting Stachys's confirmation).
export function followupSchedule({ sentOn, validDays }) {
  const valid = validDaysOf(validDays);
  const days = valid === DEFAULT_VALID_DAYS
    ? FOLLOWUP_DAYS
    : [...new Set([...FOLLOWUP_DAYS.slice(0, -1), valid - 5])]
        .filter((d) => d >= 1 && d <= Math.max(1, valid - 5))
        .sort((a, b) => a - b);
  return days.map((day) => ({ day, dueOn: addDays(sentOn, day) }));
}

// At most one message per run: if several are overdue (after a pause, say),
// only the latest is sent and the earlier ones are marked skipped.
export function nextFollowup({
  sentOn, validDays, today, sentDays = [], respondedOn, signedOn, paused = false,
}) {
  if (respondedOn || signedOn) return { send: null, skip: [], stopped: signedOn ? 'signed' : 'responded' };
  if (paused) return { send: null, skip: [], stopped: 'paused' };
  if (!estimateWindow({ sentOn, validDays, today }).canSign) return { send: null, skip: [], stopped: 'expired' };
  const last = Math.max(0, ...sentDays);
  const due = followupSchedule({ sentOn, validDays })
    .filter((f) => f.day > last && f.dueOn <= today);
  return { send: due.at(-1) ?? null, skip: due.slice(0, -1).map((f) => f.day), stopped: null };
}
