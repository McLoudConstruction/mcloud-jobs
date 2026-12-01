// Plain relative time for the portal: "Today", "Tomorrow", "In 3 days",
// "Next week", "In about 3 weeks". Dates are 'YYYY-MM-DD' strings compared by
// calendar day so a customer's time zone cannot move them (see nextVisit.js).

const MS = 86400000;
const toUTC = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

export function daysBetween(fromIso, toIso) {
  return Math.round((toUTC(toIso) - toUTC(fromIso)) / MS);
}

export function relativeDay(iso, today) {
  const n = daysBetween(today, iso);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n <= 6) return `In ${n} days`;
  if (n >= 7 && n <= 13) return 'Next week';
  if (n >= 14 && n <= 60) return `In about ${Math.round(n / 7)} weeks`;
  if (n > 60) return `In about ${Math.round(n / 30)} months`;
  if (n < -1 && n >= -6) return `${-n} days ago`;
  if (n < -6) return `${Math.round(-n / 7)} weeks ago`;
  return '';
}

// The big countdown numeral: { value, unit } or { value: 'TODAY' }.
export function countdown(iso, today) {
  const n = daysBetween(today, iso);
  if (n < 0) return null;
  if (n === 0) return { value: 'TODAY', unit: '' };
  if (n === 1) return { value: '1', unit: 'DAY' };
  return { value: String(n), unit: 'DAYS' };
}

export function weekdayName(iso) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' });
}

export function fullDay(iso) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

// "2 hours ago", "Yesterday", "Nov 28". For story bylines.
export function timeAgo(iso, now = new Date()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const mins = Math.round((now.getTime() - t) / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins} minutes ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.round(hrs / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
