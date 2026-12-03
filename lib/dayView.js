// What is already on one day of the office calendar, for checking a requested
// time against it. Pure.
import { EVENT_TYPE_LABELS } from './constants.js';

const pad = n => String(n).padStart(2, '0');
export const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function minutesOf(time) {
  if (!time) return null;
  const [h, m] = String(time).split(':').map(Number);
  return h * 60 + (m || 0);
}

export function clock(minutes) {
  if (minutes === null || minutes === undefined) return '';
  const h = Math.floor(minutes / 60);
  return `${h % 12 || 12}:${pad(minutes % 60)} ${h < 12 ? 'AM' : 'PM'}`;
}

// Entries without an end are taken to last an hour.
const HOUR = 60;

export function dayItems(iso, { events = [], bidWalks = [], busy = [], jobs = [], blackouts = [] } = {}) {
  const allDay = [];
  const timed = [];
  const add = (item, start, end) => (start === null ? allDay.push(item) : timed.push({ ...item, start, end: end ?? start + HOUR }));

  for (const e of events.filter(x => x.event_date === iso)) {
    const label = EVENT_TYPE_LABELS[e.event_type] || 'Event';
    const who = e.jobs?.customer_name;
    add({ key: `ev-${e.id}`, kind: 'event', title: [label, who, e.description].filter(Boolean).join(' · ') }, minutesOf(e.event_time));
  }
  const dayStart = new Date(`${iso}T00:00:00`);
  const dayEnd = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() + 1);
  for (const b of bidWalks) {
    const at = new Date(b.bid_walk_scheduled_at);
    if (at < dayStart || at >= dayEnd) continue;
    add({ key: `bw-${b.id}`, kind: 'event', title: `Walkthrough · ${b.contact_name || b.company || 'Lead'}` }, at.getHours() * 60 + at.getMinutes());
  }
  busy.forEach((b, i) => {
    const from = new Date(b.start_at);
    const to = new Date(b.end_at);
    if (from >= dayEnd || to <= dayStart) return;
    const whole = from <= dayStart && to >= dayEnd;
    add({ key: `busy-${i}`, kind: 'personal', title: `${b.title || 'Busy'} (personal)` },
      whole ? null : from <= dayStart ? 0 : from.getHours() * 60 + from.getMinutes(),
      to >= dayEnd ? 24 * 60 : to.getHours() * 60 + to.getMinutes());
  });
  for (const j of jobs) {
    if (!j.scheduled_start_date) continue;
    const end = j.scheduled_end_date && j.scheduled_end_date > j.scheduled_start_date ? j.scheduled_end_date : j.scheduled_start_date;
    if (j.scheduled_start_date > iso || end < iso) continue;
    allDay.push({ key: `job-${j.id}`, kind: 'job', title: ['Job', j.project_number && `#${j.project_number}`, j.customer_name].filter(Boolean).join(' ') });
  }
  for (const b of blackouts) {
    if (b.start_date > iso || (b.end_date || b.start_date) < iso) continue;
    allDay.push({ key: `bl-${b.id}`, kind: 'blackout', title: `Customer blackout · ${b.jobs?.customer_name || 'customer'}` });
  }
  timed.sort((a, b) => a.start - b.start);
  return { allDay, timed };
}

// Timed entries that overlap an hour starting at `time`.
export function conflicts(timed, time) {
  const start = minutesOf(time);
  if (start === null) return [];
  return timed.filter(t => t.start < start + HOUR && t.end > start);
}

// The hours to draw: the working day, stretched to fit anything outside it.
export function hourRange(timed, time) {
  const marks = [...timed.map(t => t.start), minutesOf(time)].filter(m => m !== null);
  const ends = [...timed.map(t => t.start + 1), minutesOf(time) === null ? null : minutesOf(time) + 1].filter(m => m !== null);
  const first = Math.min(7, ...marks.map(m => Math.floor(m / 60)));
  const last = Math.max(18, ...ends.map(m => Math.floor(m / 60)));
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}
