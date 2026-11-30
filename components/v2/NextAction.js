'use client';
// The button for a next step, and "Not now", which puts it off until tomorrow.
import { useState } from 'react';
import Link from 'next/link';
import { stepHref } from '../../lib/links';
import { snooze } from '../../lib/jobBoardData';
import { askConfirm, notify } from '../../lib/dialogs';
import { supabase } from '../../lib/supabaseClient';
import { tracksOutside, sentOutsidePatch } from '../../lib/outsideContract';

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

// Records a send that happened by hand. An estimate needs migration 200, which
// is what keeps the automatic reminders off it.
export const canMarkSent = (job, step) => step?.key === 'contract' || (step?.key === 'send' && tracksOutside(job));

export function MarkSent({ job, step, today, onDone }) {
  const [busy, setBusy] = useState(false);
  if (!canMarkSent(job, step)) return null;
  const contract = step.key === 'contract';
  async function mark() {
    const what = contract ? 'contract' : 'estimate';
    if (!(await askConfirm(`Mark the ${what} as sent today? Nothing is emailed to the client.`))) return;
    setBusy(true);
    const patch = contract ? { contract_sent_at: new Date().toISOString() } : sentOutsidePatch(job, today);
    const { error } = await supabase.from('jobs').update(patch).eq('id', job.id);
    setBusy(false);
    if (error) { notify(`Not saved: ${error.message}`); return; }
    onDone?.();
  }
  return <button type="button" className="v2-btn" onClick={mark} disabled={busy}>Mark as sent</button>;
}
