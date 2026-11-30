'use client';
// The button for a next step, and "Not now", which puts it off until tomorrow.
import Link from 'next/link';
import { stepHref } from '../../lib/links';
import { snooze } from '../../lib/jobBoardData';
import { notify } from '../../lib/dialogs';

export const tomorrow = today => new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

export function ActionLink({ job, step, builder, primary, wide }) {
  if (!step?.action) return null;
  return (
    <Link className={`v2-btn ${primary ? 'v2-primary' : ''} ${wide ? 'v2-wide' : ''}`} href={stepHref(job, step.action.dest, { builder })}>
      {step.action.label}
    </Link>
  );
}

export function NotNow({ job, step, today, email, onDone }) {
  return (
    <button type="button" className="v2-link" onClick={() => snooze(job.id, step.key, tomorrow(today), email)
      .then(onDone)
      .catch(err => notify(`Could not put this off: ${err.message}. Make sure migration 198 has been run.`))}>
      Not now
    </button>
  );
}
