'use client';
// Book a walkthrough or visit on a job. It goes on the calendar and needs no
// start date: that is only for planning the work.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../lib/supabaseClient';
import { askConfirm } from '../lib/dialogs';
import { EVENT_TYPE_LABELS } from '../lib/constants';
import { isoDay } from '../lib/estimateModel';
import { visitPayload, splitVisits, visitWhen, VISIT_TYPES } from '../lib/visits';

export default function WalkthroughBooker({ job, userId, onChanged }) {
  const today = isoDay(new Date(), 'America/Chicago');
  const early = ['new', 'inspected', 'proposal_delivered'].includes(job.stage);
  const [type, setType] = useState(early ? 'bid_walk' : 'site_visit');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [share, setShare] = useState(true);
  const [visits, setVisits] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: failed } = await supabase.from('schedule_events').select('*').eq('job_id', job.id).in('event_type', VISIT_TYPES).order('event_date');
    if (failed) setError(`Visits could not be loaded: ${failed.message}`);
    setVisits(data || []);
  }, [job.id]);
  useEffect(() => { load(); }, [load]);

  async function book(e) {
    e.preventDefault();
    if (!date) { setError('Pick a date.'); return; }
    setBusy(true); setError('');
    const { error: failed } = await supabase.from('schedule_events').insert(visitPayload({ jobId: job.id, type, date, time, share, userId }));
    setBusy(false);
    if (failed) { setError(`Not booked: ${failed.message}`); return; }
    setDate(''); setTime('');
    await load();
    onChanged?.();
  }

  async function remove(visit) {
    if (!(await askConfirm(`Cancel the ${(EVENT_TYPE_LABELS[visit.event_type] || 'visit').toLowerCase()} on ${visitWhen(visit)}?`))) return;
    const { error: failed } = await supabase.from('schedule_events').delete().eq('id', visit.id);
    if (failed) { setError(`Not cancelled: ${failed.message}`); return; }
    await load();
    onChanged?.();
  }

  const { upcoming, past } = splitVisits(visits || [], today);
  const row = (visit, done) => (
    <li key={visit.id} className="wb-visit">
      <span><b>{EVENT_TYPE_LABELS[visit.event_type] || visit.event_type}</b> {visitWhen(visit)}{done ? ' (past)' : ''}</span>
      {!done && <button type="button" className="btn btn-sm" onClick={() => remove(visit)}>Cancel visit</button>}
    </li>
  );

  return (
    <section className="card wb" aria-label="Walkthroughs and visits">
      <h3>Walkthroughs and visits</h3>
      <form className="wb-form" onSubmit={book}>
        <label>What
          <select value={type} onChange={e => setType(e.target.value)}>
            {VISIT_TYPES.map(k => <option key={k} value={k}>{EVENT_TYPE_LABELS[k]}</option>)}
          </select>
        </label>
        <label>Date<input type="date" value={date} min={today} onChange={e => setDate(e.target.value)} /></label>
        <label>Time<input type="time" step={900} value={time} onChange={e => setTime(e.target.value)} /></label>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Booking…' : 'Book'}</button>
      </form>
      <label className="wb-share"><input type="checkbox" checked={share} onChange={e => setShare(e.target.checked)} /> Show on the customer portal</label>
      {error && <div className="error-text" role="alert">{error}</div>}
      {(upcoming.length > 0 || past.length > 0) && <ul className="wb-list">{upcoming.map(v => row(v, false))}{past.map(v => row(v, true))}</ul>}
      <div className="wb-links">
        {upcoming.some(v => v.event_type === 'bid_walk') && <Link className="btn btn-sm" href={`/jobs/${job.id}/walkthrough`}>Start walkthrough</Link>}
      </div>
    </section>
  );
}
