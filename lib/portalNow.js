// What the Now page says. Pure functions so the wording is testable.
// Rules from the spec: never "On schedule" or "behind"; "Day X of about Y"
// only when Stachys has set a start date and a planned duration.
import { daysBetween, weekdayName } from './portalRelative.js';

const isWeekday = iso => { const d = new Date(`${iso}T12:00:00`).getDay(); return d !== 0 && d !== 6; };

// Work days from start through today, inclusive. 0 before the start date.
export function workDaysThrough(startIso, todayIso) {
  if (!startIso || !todayIso || todayIso < startIso) return 0;
  const span = daysBetween(startIso, todayIso);
  let count = 0;
  for (let i = 0; i <= span; i++) {
    const d = new Date(`${startIso}T12:00:00`); d.setDate(d.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (isWeekday(iso)) count++;
  }
  return count;
}

// Planned duration in days: an entered duration, else the sum of published
// phase durations. null when neither is known.
export function plannedDays({ plannedDuration, phases = [] }) {
  const entered = Number(plannedDuration);
  if (Number.isFinite(entered) && entered > 0) return Math.round(entered);
  const sum = phases.reduce((a, p) => a + (Number(p.duration_days) || 0), 0);
  return sum > 0 ? Math.round(sum) : null;
}

// { day, of } or null. Only after the project has started.
export function dayCount({ startDate, today, plannedDuration, phases }) {
  const of = plannedDays({ plannedDuration, phases });
  if (!startDate || !of || today < startDate) return null;
  const day = workDaysThrough(startDate, today);
  return day > 0 ? { day, of } : null;
}

// The first sentence of an update, trimmed to a headline.
export function firstSentence(text, max = 90) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const m = clean.match(/^.*?[.!?](?=\s|$)/);
  const sentence = (m ? m[0] : clean).trim();
  return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence;
}

// The headline sentence and the kicker above it.
export function nowHeadline({ job, today, latestUpdate = null, counter = null, stageLabel = '' }) {
  const kicker = counter ? `Day ${counter.day} of about ${counter.of}` : stageLabel;
  if (!job.contract_signed && ['approved', 'scheduled', 'proposal_delivered'].includes(job.stage)) {
    return { kicker: 'Contract next', headline: 'Next: sign your contract.' };
  }
  const fromUpdate = latestUpdate?.headline || firstSentence(latestUpdate?.work_completed);
  if (job.stage === 'active' && fromUpdate) return { kicker, headline: fromUpdate };
  if (job.stage === 'active') return { kicker, headline: 'Work is underway.' };
  if (job.stage === 'completed') return { kicker, headline: 'Almost there.' };
  if (job.stage === 'invoiced') return { kicker, headline: 'Your project is finished.' };
  if (job.stage === 'paid') return { kicker, headline: 'Your project is finished.' };
  // Signed, before the work starts.
  if (job.start_date && today < job.start_date) {
    const n = daysBetween(today, job.start_date);
    return { kicker, headline: n <= 7 ? `Day 1 is ${weekdayName(job.start_date)}.` : "You're on the calendar." };
  }
  return { kicker, headline: fromUpdate || "You're signed up. We will confirm your start day." };
}
