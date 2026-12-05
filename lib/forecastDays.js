// A daily forecast record is for a calendar date, stamped at midnight UTC.
// Read it as that date. Reading it as a moment in Missouri lands on the evening
// before, which named every day one day early.
export const forecastDate = at => new Date(at).toISOString().slice(0, 10);

export const forecastWeekday = (at, length = 'short') => new Date(at).toLocaleDateString('en-US', { weekday: length, timeZone: 'UTC' });

// Today's date (YYYY-MM-DD) where the work is.
export const localDate = (now = new Date(), tz = 'America/Chicago') => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

// Drops days that are already over, which a cached forecast can still hold.
export const fromToday = (daily, now = new Date()) => (daily || []).filter(d => forecastDate(d.at) >= localDate(now));
