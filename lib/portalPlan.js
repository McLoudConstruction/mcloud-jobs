// The plan page: phases in plain words, never "on schedule" or "behind".
import { daysBetween, relativeDay } from './portalRelative.js';

const short = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// [{ id, label, state: 'done'|'now'|'next'|'later', when, range }]
export function planRows(phases = [], today) {
  return [...phases]
    .filter(p => p.start_date)
    .sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)) || (a.sort_order || 0) - (b.sort_order || 0))
    .map(p => {
      const end = p.end_date || p.start_date;
      const range = end !== p.start_date ? `${short(p.start_date)} to ${short(end)}` : short(p.start_date);
      let state = 'later'; let when;
      if (daysBetween(today, end) < 0) { state = 'done'; when = 'Done'; }
      else if (daysBetween(today, p.start_date) <= 0) { state = 'now'; when = 'Happening now'; }
      else { when = `Starts ${relativeDay(p.start_date, today).toLowerCase()}`; }
      return { id: p.id, label: p.label, state, when, range };
    })
    .map((r, i, all) => (r.state === 'later' && !all.slice(0, i).some(x => x.state === 'next' || x.state === 'later') ? { ...r, state: 'next' } : r));
}

const ics = s => String(s).replace(/[\;,]/g, m => `\\${m}`).replace(/\n/g, '\\n');
const day = iso => iso.replace(/-/g, '');
const nextDay = iso => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10).replace(/-/g, ''); };

// One-time calendar file with a line per phase (all-day events).
export function buildIcs(phases = [], projectName = 'Your project') {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//McLoud Construction//Portal//EN', 'CALSCALE:GREGORIAN'];
  for (const p of phases) {
    if (!p.start_date) continue;
    const end = p.end_date || p.start_date;
    lines.push('BEGIN:VEVENT', `UID:${p.id}@mcloudconstruction.com`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART;VALUE=DATE:${day(p.start_date)}`, `DTEND;VALUE=DATE:${nextDay(end)}`, `SUMMARY:${ics(`${projectName}: ${p.label}`)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
