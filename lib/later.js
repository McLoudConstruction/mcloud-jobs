// Putting something off until a chosen day. Pure: dates are 'YYYY-MM-DD'.
const at = day => new Date(`${day}T12:00:00Z`);
export const addDays = (day, n) => new Date(at(day).getTime() + n * 86400000).toISOString().slice(0, 10);

export const dayLabel = day => at(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

export function laterChoices(today) {
  // Monday of next week.
  const monday = addDays(today, ((8 - at(today).getUTCDay()) % 7) || 7);
  const choices = [
    { label: 'Tomorrow', date: addDays(today, 1) },
    { label: 'Next Monday', date: monday },
    { label: 'Next Tuesday', date: addDays(monday, 1) },
    { label: 'In 2 weeks', date: addDays(today, 14) },
    { label: 'In 30 days', date: addDays(today, 30) },
  ];
  // On a Sunday, Monday is tomorrow: show it once.
  return choices.filter((c, i) => choices.findIndex(o => o.date === c.date) === i);
}

export function laterProblem(date, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return 'Pick a date.';
  if (date <= today) return 'Pick a date after today.';
  return '';
}

// New inquiries for the Today list: recent ones, and any whose chosen day has come.
export function dueInquiries(leads, today, now = Date.now()) {
  return leads.filter(o => o.stage === 'prospecting' && (o.snoozed_until ? o.snoozed_until <= today : now - Date.parse(o.created_at) < 30 * 86400000));
}
export const putOffInquiries = (leads, today) => leads.filter(o => o.stage === 'prospecting' && o.snoozed_until > today);
