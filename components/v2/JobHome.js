'use client';
// The Home of a job: the next step, a place to log something, and everything
// that has happened.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { queueInternalUpdate, flushQueue } from '../../lib/syncQueue';
import { buildTimeline, filterTimeline, TIMELINE_FILTERS } from '../../lib/jobTimeline';
import { ActionLink, NotNow } from './NextAction';
import { jobHref } from '../../lib/links';

const SHOWN = 12;
const when = at => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function useTimeline(job, tick) {
  const [items, setItems] = useState(null);
  const [counts, setCounts] = useState({ photos: 0, opens: 0 });
  const [failed, setFailed] = useState(false);
  const id = job?.id;

  useEffect(() => {
    if (!id) return;
    let live = true;
    const read = (table, columns, filter = q => q) => filter(supabase.from(table).select(columns).eq('job_id', id))
      .order('created_at', { ascending: false }).limit(200)
      .then(({ data, error }) => { if (error) setFailed(true); return data || []; });
    Promise.all([
      read('job_questions', 'sender, message, response, responded_at, created_at'),
      supabase.from('email_messages').select('*').eq('job_id', id).order('received_at', { ascending: false }).limit(100).then(r => r.data || []),
      read('estimate_engagement_events', 'session_key, viewer, created_at', q => q.eq('event', 'open')),
      supabase.from('estimate_approvals').select('approved_at, total').eq('job_id', id).eq('status', 'active').then(r => r.data || []),
      read('job_updates', 'work_completed, issues_notes, next_steps, is_internal, sent_at, created_at'),
      read('job_photos', 'created_at'),
      read('invoices', 'amount, sent_at, paid_at, created_at'),
      read('receipts', 'vendor_name, amount, created_at'),
      read('change_orders', 'amount, sent_at, co_signatures, created_at'),
      read('punch_items', 'kind, title, created_at'),
    ]).then(([questions, emails, opens, approvals, updates, photos, invoices, receipts, changeOrders, punch]) => {
      if (!live) return;
      setCounts({ photos: photos.length, opens: new Set(opens.map(o => o.session_key)).size });
      setItems(buildTimeline({ job, questions, emails, opens, approvals, updates, photos, invoices, receipts, changeOrders, punch }));
    });
    return () => { live = false; };
    // The job row itself only matters for its own dates.
  }, [id, tick, job?.proposal_sent_at, job?.contract_sent_at, job?.contract_finalized_at]); // eslint-disable-line react-hooks/exhaustive-deps

  return { items, counts, failed };
}

export function NextUpCard({ job, step, builder, today, email, onChanged, ready }) {
  if (!ready) return <div className="v2-skeleton" style={{ height: 150 }} />;
  if (!step) {
    return (
      <section className="v2-next quiet" aria-label="Next up">
        <div className="v2-kicker">Next up</div>
        <p>Nothing is waiting on this job.</p>
      </section>
    );
  }
  return (
    <section className="v2-next" aria-label="Next up">
      <div className="v2-next-top"><div className="v2-kicker">Next up</div><small>{step.why}</small></div>
      <p>{step.sentence}</p>
      <div className="v2-need-actions">
        <ActionLink job={job} step={step} builder={builder} primary={step.needsYou} />
        {step.needsYou && <NotNow job={job} step={step} today={today} email={email} onDone={onChanged} />}
      </div>
    </section>
  );
}

export function Composer({ job, email, won, onCreate, onSaved }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  async function save() {
    if (!text.trim() || busy) return;
    setBusy(true); setNote('');
    try {
      // Saved on this device first, so it survives a dropped signal.
      await queueInternalUpdate({ jobId: job.id, text: text.trim(), createdByEmail: email });
      setText('');
      await flushQueue();
      setNote(navigator.onLine ? 'Saved to the daily log.' : 'Saved on this device. It will upload when you are back online.');
      onSaved();
    } catch (err) {
      setNote(`Not saved: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="v2-panel v2-composer" aria-label="Add to this job">
      <textarea rows={2} value={text} onChange={e => setText(e.target.value)} placeholder="Log something on this job (staff only)" aria-label="Daily log note" />
      <div className="v2-chips">
        <button type="button" className="v2-btn v2-primary" onClick={save} disabled={busy || !text.trim()}>{busy ? 'Saving…' : 'Save daily log'}</button>
        {won && <button type="button" className="v2-chip" onClick={() => onCreate('updates')}>Client update</button>}
        <button type="button" className="v2-chip" onClick={() => onCreate('photos')}>Photo</button>
        <button type="button" className="v2-chip" onClick={() => onCreate('jobCosts')}>Receipt</button>
        {won && <button type="button" className="v2-chip" onClick={() => onCreate('changeOrders')}>Change order</button>}
      </div>
      {note && <div className="v2-muted" role="status">{note}</div>}
    </section>
  );
}

export function Timeline({ jobId, items, failed }) {
  const [filter, setFilter] = useState('all');
  const [all, setAll] = useState(false);
  const shown = filterTimeline(items || [], filter);
  return (
    <section className="v2-panel" aria-label="Timeline">
      <div className="v2-timeline-head">
        <h3>Timeline</h3>
        <div className="v2-chips">
          {TIMELINE_FILTERS.map(f => <button key={f.key} type="button" className={`v2-chip small ${filter === f.key ? 'active' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>)}
        </div>
      </div>
      {!items && <div className="v2-skeleton" />}
      {failed && <div className="v2-muted">Some history could not be loaded.</div>}
      {items && !shown.length && <div className="v2-empty">Nothing here yet.</div>}
      <ul className="v2-timeline">
        {shown.slice(0, all ? shown.length : SHOWN).map((item, i) => (
          <li key={`${item.at}-${i}`} className={item.kind}>
            <time dateTime={item.at}>{when(item.at)}</time>
            <Link href={jobHref(jobId, item.dest === 'contract' ? 'scope' : item.dest)}>
              <span>{item.text}</span><small>{item.source}</small>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length > SHOWN && <button type="button" className="v2-link" onClick={() => setAll(v => !v)}>{all ? 'Show less' : `Show all ${shown.length}`}</button>}
    </section>
  );
}

export function JobContext({ job, opens, approved, inviting, onInvite, onClient, onPortal }) {
  return (
    <>
      <section className="v2-panel" aria-label="Client">
        <h3>Client</h3>
        <b>{job.customer_name || 'No name yet'}</b>
        <div className="v2-muted v2-contact">
          {job.customer_email && <a href={`mailto:${job.customer_email}`}>{job.customer_email}</a>}
          {job.customer_phone && <a href={`tel:${job.customer_phone}`}>{job.customer_phone}</a>}
        </div>
        <div className="v2-context-row">
          <span>Portal</span>
          <span className={`v2-pill ${job.portal_invited_at ? 'green' : ''}`}>{job.portal_invited_at ? 'Invited' : 'Not invited'}</span>
        </div>
        <button type="button" className="v2-btn v2-wide" onClick={onInvite} disabled={inviting}>{inviting ? 'Sending…' : job.portal_invited_at ? 'Send invite again' : 'Invite to portal'}</button>
        <div className="v2-chips" style={{ marginTop: 6 }}>
          <button type="button" className="v2-link" onClick={onClient}>Client details</button>
          <button type="button" className="v2-link" onClick={onPortal}>Portal and notifications</button>
        </div>
      </section>
      {job.proposal_sent_at && (
        <section className="v2-panel" aria-label="Estimate activity">
          <h3>Estimate</h3>
          <div className="v2-context-row"><span>Sent</span><b>{new Date(job.proposal_sent_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</b></div>
          <div className="v2-context-row"><span>Visits by the client</span><b>{opens}</b></div>
          <div className="v2-context-row"><span>Approved</span><b>{approved ? 'Yes' : 'Not yet'}</b></div>
        </section>
      )}
    </>
  );
}
