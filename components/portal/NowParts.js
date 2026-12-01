'use client';
import { weekdayName, relativeDay, countdown, fullDay } from '../../lib/portalRelative';

// The felt-progress ribbon: segments sized by phase duration. Done = ink,
// current = part tan, future = rule. role="img" with a text alternative.
export function PhaseRibbon({ phases, today }) {
  if (!phases?.length) return null;
  const current = phases.findIndex(p => p.start_date <= today && today <= p.end_date);
  const done = idx => (current === -1 ? phases[idx].end_date < today : idx < current);
  const now = current === -1 ? null : phases[current];
  const next = phases.find((p, i) => (current === -1 ? p.start_date > today : i > current));
  const text = now ? `Phase ${current + 1} of ${phases.length}, ${now.label}, today` : done(phases.length - 1) ? 'All phases are done' : `Not started. First: ${phases[0].label}`;
  return (
    <div className="pt-ribbon">
      <div className="pt-ribbon-bar" role="img" aria-label={text}>
        {phases.map((p, i) => <div key={p.id || i} className={`pt-seg${done(i) ? ' is-done' : ''}${i === current ? ' is-now' : ''}`} style={{ flexGrow: Math.max(1, Number(p.duration_days) || 1) }} />)}
      </div>
      <p className="pt-ribbon-text" aria-hidden="true">
        {now ? <>Now: <strong>{now.label}</strong></> : null}
        {now && next ? ' · ' : null}
        {next ? <>Next: <strong>{next.label}</strong></> : null}
      </p>
    </div>
  );
}

// At most one thing that needs the customer.
export function NeedsYou({ need, empty }) {
  if (!need) return <p className="pt-quiet">{empty}</p>;
  return (
    <section className={`pt-need${need.mandatory ? ' is-required' : ''}`} aria-labelledby="need-title">
      <p className="pt-eyebrow">{need.eyebrow}</p>
      <h2 id="need-title">{need.title}</h2>
      {need.body && <p>{need.body}</p>}
      <a className="pt-go" href={need.href}>{need.action}</a>
    </section>
  );
}

// The next visit: big numeral, who/when, what it means.
export function Countdown({ visit, today, empty }) {
  if (!visit) return <p className="pt-quiet">{empty}</p>;
  const c = countdown(visit.date, today);
  const what = visit.kind === 'start' ? 'Your project starts' : visit.kind === 'event' ? 'We will be there' : 'We will be on site';
  const phases = visit.phaseLabels?.length ? `Working on: ${visit.phaseLabels.slice(0, 3).join(', ')}` : '';
  return (
    <section className="pt-count" aria-label="Next visit">
      {c && <div><span className="pt-count-num">{c.value}</span>{c.unit && <span className="pt-count-unit">{c.unit}</span>}</div>}
      <p><strong>{what} {relativeDay(visit.date, today).toLowerCase()}.</strong></p>
      <p className="pt-when"><time dateTime={visit.date}>{fullDay(visit.date)}</time>{visit.time ? `, ${visit.time}` : ''}{phases ? ` · ${phases}` : ''}</p>
    </section>
  );
}

export { weekdayName };
