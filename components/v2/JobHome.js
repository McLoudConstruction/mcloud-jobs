'use client';
import { gcByChoice } from '../../lib/estimateModel';
// The Home of a job: the next step, a place to log something, and everything
// that has happened.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { queueInternalUpdate, flushQueue } from '../../lib/syncQueue';
import { buildTimeline, filterTimeline, TIMELINE_FILTERS } from '../../lib/jobTimeline';
import { ActionLink, NotNow, MarkSent } from './NextAction';
import { jobHref } from '../../lib/links';
import { fmtMoney } from '../../lib/format';
import SectionHead from './SectionHead';

const SHOWN = 8;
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
      read('change_orders', 'amount, sent_at, co_signatures, approved_at, created_at'),
      read('punch_items', 'kind, title, created_at'),
    ]).then(([questions, emails, opens, approvals, updates, photos, invoices, receipts, changeOrders, punch]) => {
      if (!live) return;
      setCounts({ photos: photos.length, opens: new Set(opens.map(o => o.session_key)).size });
      setItems(buildTimeline({ job, questions, emails, opens, approvals, updates, photos, invoices, receipts, changeOrders, punch }));
    });
    return () => { live = false; };
    // The job row itself only matters for its own dates.
  }, [id, tick, job?.proposal_sent_at, job?.contract_sent_at, job?.contract_finalized_at, job?.contract_source, job?.notice_to_owner_given_on]); // eslint-disable-line react-hooks/exhaustive-deps

  return { items, counts, failed };
}

export function NextUpCard({ job, step, builder, today, email, onChanged, ready }) {
  if (!ready) return <div className="lt-nextup" aria-label="Next up"><div><div className="lt-eyebrow tan">Next up</div><p>Loading…</p></div></div>;
  return (
    <section className="lt-nextup" aria-label="Next up">
      <div>
        <div className="lt-eyebrow tan">Next up{step?.why ? ` · ${step.why}` : ''}</div>
        <p>{step ? step.sentence : 'Nothing is waiting on this job.'}</p>
      </div>
      {step && (
        <div className="lt-actions">
          <ActionLink job={job} step={step} builder={builder} primary={step.needsYou} />
          <MarkSent job={job} step={step} today={today} onDone={onChanged} />
          {step.needsYou && <NotNow job={job} step={step} today={today} email={email} onDone={onChanged} />}
        </div>
      )}
    </section>
  );
}

// The price in a sentence, then each Choice and Option on its own line.
export function MoneySection({ job, money, tick, onOpen }) {
  const [parts, setParts] = useState({ choices: [], groups: [] });
  const id = job.id;
  useEffect(() => {
    let live = true;
    Promise.all([
      supabase.from('estimate_scope_options').select('*').eq('job_id', id).order('sort_order'),
      supabase.from('estimate_groups').select('*').eq('job_id', id).order('sort_order'),
    ]).then(([c, g]) => { if (live) setParts({ choices: c.data || [], groups: g.data || [] }); });
    return () => { live = false; };
  }, [id, tick]);

  const signed = !!job.contract_finalized_at;
  const extras = parts.groups.filter(g => !g.is_general_conditions);
  const general = parts.groups.find(g => g.is_general_conditions);
  const priced = v => (Number(v) ? fmtMoney(v) : 'No price');
  return (
    <section aria-labelledby="job-money">
      <SectionHead id="job-money" title="Money"><button type="button" className="lt-sh-link" onClick={onOpen}>Open estimate</button></SectionHead>
      <p className="lt-moneyline">
        {money.price
          ? <>The {signed ? 'contract' : 'estimate'} is <span className="lt-num">{fmtMoney(money.price)}</span>{money.margin !== null && <> at a <span className="lt-num">{money.margin.toFixed(1)}%</span> margin</>}. </>
          : <>This job is not priced yet. </>}
        {money.paid > 0 ? <><span className="lt-num">{fmtMoney(money.paid)}</span> has been paid.</> : 'Nothing has been paid yet.'}
        {money.next && <> Next payment: {money.next}.</>}
      </p>
      {parts.choices.map(c => <div key={c.id} className="lt-line"><span>{c.label || 'Choice'}</span><span className="lt-num">{priced(c.price)}</span></div>)}
      {extras.map(g => <div key={g.id} className="lt-line"><span>Option: {g.label || 'Unnamed'}</span><span className="lt-num lt-muted">{Number(g.price) ? `+${fmtMoney(g.price)}` : 'No price'}</span></div>)}
      {general && !gcByChoice(parts.choices) && <div className="lt-line"><span>{general.label || 'General conditions'}, charged once</span><span className="lt-num lt-muted">{priced(general.price)}</span></div>}
      {general && gcByChoice(parts.choices) && parts.choices.map(c => <div key={`gc-${c.id}`} className="lt-line"><span>{general.label || 'General conditions'}, {c.label || 'Choice'}</span><span className="lt-num lt-muted">{priced(c.gc_price)}</span></div>)}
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
    <section className="v2-composer" aria-labelledby="job-add">
      <SectionHead id="job-add" title="Add to this job" />
      <textarea rows={2} value={text} onChange={e => setText(e.target.value)} placeholder="Log something on this job (staff only)" aria-label="Daily log note" />
      <div className="v2-chips">
        <button type="button" className="v2-btn v2-primary" onClick={save} disabled={busy || !text.trim()}>{busy ? 'Saving…' : 'Save daily log'}</button>
        {won && <button type="button" className="lt-text" onClick={() => onCreate('updates')}>Client update</button>}
        <button type="button" className="lt-text" onClick={() => onCreate('photos')}>Photo</button>
        <button type="button" className="lt-text" onClick={() => onCreate('jobCosts')}>Receipt</button>
        {won && <button type="button" className="lt-text" onClick={() => onCreate('changeOrders')}>Change order</button>}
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
    <section aria-labelledby="job-history">
      <SectionHead id="job-history" title="What happened">
        {TIMELINE_FILTERS.map(f => <button key={f.key} type="button" className={`lt-filter ${filter === f.key ? 'on' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>)}
      </SectionHead>
      {!items && <div className="lt-empty">Loading…</div>}
      {failed && <div className="lt-note">Some history could not be loaded.</div>}
      {items && !shown.length && <div className="lt-empty">Nothing here yet.</div>}
      <ul className="lt-history">
        {shown.slice(0, all ? shown.length : SHOWN).map((item, i) => (
          <li key={`${item.at}-${i}`} className={item.kind}>
            <time dateTime={item.at}>{when(item.at)}</time>
            <Link href={jobHref(jobId, item.dest === 'contract' ? 'scope' : item.dest)}>
              <span>{item.text}</span><small>{item.source}</small>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length > SHOWN && <button type="button" className="lt-text" onClick={() => setAll(v => !v)}>{all ? 'Show less' : `Show all ${shown.length}`}</button>}
    </section>
  );
}

export function JobContext({ job, opens, photos, approved, inviting, onInvite, onClient, onPortal, onPhotos, onFiles }) {
  const short = v => new Date(String(v).length === 10 ? `${v}T12:00:00` : v).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return (
    <>
      <section aria-labelledby="job-details-head">
        <SectionHead id="job-details-head" title="Details"><button type="button" className="lt-sh-link" onClick={onClient}>Edit</button></SectionHead>
        <dl className="lt-dl">
          <div><dt>Client</dt><dd>{job.customer_name || 'No name yet'}</dd></div>
          <div><dt>Email</dt><dd>{job.customer_email ? <a href={`mailto:${job.customer_email}`}>{job.customer_email}</a> : <span className="lt-muted">None</span>}</dd></div>
          <div><dt>Phone</dt><dd>{job.customer_phone ? <a href={`tel:${job.customer_phone}`}>{job.customer_phone}</a> : <span className="lt-muted">None</span>}</dd></div>
          <div><dt>Portal</dt><dd>{job.portal_invited_at ? `Invited ${short(job.portal_invited_at)}` : <span className="lt-muted">Not invited</span>}</dd></div>
          <div><dt>Start</dt><dd>{job.scheduled_start_date ? short(job.scheduled_start_date) : <span className="lt-muted">Not scheduled</span>}</dd></div>
        </dl>
        <div className="lt-actions" style={{ justifyContent: 'flex-start', marginTop: 10 }}>
          <button type="button" className="v2-btn" onClick={onInvite} disabled={inviting}>{inviting ? 'Sending…' : job.portal_invited_at ? 'Send invite again' : 'Invite to portal'}</button>
          <button type="button" className="lt-text" onClick={onPortal}>Portal settings</button>
        </div>
      </section>
      {job.proposal_sent_at && (
        <section aria-labelledby="job-estimate-head">
          <SectionHead id="job-estimate-head" title="Estimate" />
          <dl className="lt-dl">
            <div><dt>Sent</dt><dd>{short(job.proposal_sent_at)}</dd></div>
            <div><dt>Visits</dt><dd>{opens}</dd></div>
            <div><dt>Approved</dt><dd>{approved ? 'Yes' : 'Not yet'}</dd></div>
          </dl>
        </section>
      )}
      <section aria-labelledby="job-files-head">
        <SectionHead id="job-files-head" title="Files" />
        <button type="button" className="lt-line" onClick={onPhotos}><span>Photos</span><span className="lt-num lt-muted">{photos}</span></button>
        <button type="button" className="lt-line" onClick={onFiles}><span>Issued documents</span><span className="lt-muted">Open</span></button>
      </section>
    </>
  );
}
