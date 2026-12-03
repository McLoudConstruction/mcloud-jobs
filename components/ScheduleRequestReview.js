'use client';
// A subcontractor's schedule request beside that day of the calendar, with the
// three answers: approve, decline, or suggest another time.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PopupModal from './PopupModal';
import { supabase } from '../lib/supabaseClient';
import { EVENT_TYPE_LABELS, subPortalJobHeading } from '../lib/constants';
import { appHref } from '../lib/links';
import { dayItems, conflicts, hourRange, minutesOf, clock, isoOf } from '../lib/dayView';

const day = iso => new Date(`${iso}T00:00:00`);
const longDay = iso => day(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
const when = (date, time) => [longDay(date), time ? clock(minutesOf(time)) : 'no set time'].join(', ');
const BLACKOUTS = ['auto_applied', 'needs_review', 'approved', 'sent_to_subs'];

async function loadDay(iso) {
  const from = day(iso);
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1);
  const results = await Promise.all([
    supabase.from('schedule_events').select('*, jobs(customer_name)').eq('event_date', iso),
    supabase.from('opportunities').select('*').gte('bid_walk_scheduled_at', from.toISOString()).lt('bid_walk_scheduled_at', to.toISOString()),
    supabase.from('external_busy_events').select('title, start_at, end_at').lt('start_at', to.toISOString()).gt('end_at', from.toISOString()),
    supabase.from('jobs').select('id, project_number, customer_name, scheduled_start_date, scheduled_end_date').lte('scheduled_start_date', iso),
    supabase.from('customer_blackout_dates').select('*, jobs(customer_name)').in('status', BLACKOUTS).lte('start_date', iso),
  ]);
  const [events, bidWalks, busy, jobs, blackouts] = results.map(r => r.data || []);
  return { items: dayItems(iso, { events, bidWalks, busy, jobs, blackouts }), failed: results.some(r => r.error) };
}

export default function ScheduleRequestReview({ requestId, onClose, onAnswered }) {
  const [req, setReq] = useState(undefined);
  const [viewing, setViewing] = useState('');
  const [agenda, setAgenda] = useState(null);
  const [mode, setMode] = useState(null); // 'suggest' | 'decline'
  const [form, setForm] = useState({ date: '', time: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: failed } = await supabase.from('schedule_requests')
      .select('*, companies(company_name), jobs(project_number, customer_name, project_address)')
      .eq('id', requestId).maybeSingle();
    if (failed) setError(failed.message);
    setReq(data || null);
    if (data) {
      setViewing(data.suggested_date && data.status === 'suggested' ? data.suggested_date : data.requested_date);
      setForm({ date: data.requested_date, time: data.requested_time?.slice(0, 5) || '', note: '' });
    }
  }, [requestId]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!viewing) return undefined;
    let stale = false;
    setAgenda(null);
    loadDay(viewing).then(result => { if (!stale) setAgenda(result); });
    return () => { stale = true; };
  }, [viewing]);

  function shift(n) {
    const d = day(viewing);
    d.setDate(d.getDate() + n);
    pick(isoOf(d));
  }
  function pick(date) {
    if (!date) return;
    setViewing(date);
    if (mode === 'suggest') setForm(f => ({ ...f, date }));
  }

  async function send(name, args) {
    setBusy(true);
    setError('');
    const { error: failed } = await supabase.rpc(name, args);
    setBusy(false);
    if (failed) { setError(failed.message); return; }
    await onAnswered?.();
    onClose();
  }

  const open = req && ['pending', 'suggested'].includes(req.status);
  // The time being weighed on the day shown.
  const slot = !req ? null
    : mode === 'suggest' ? (form.date === viewing ? form.time : '')
    : req.status === 'suggested' ? (req.suggested_date === viewing ? req.suggested_time : '')
    : req.requested_date === viewing ? req.requested_time : '';
  const timed = agenda?.items.timed || [];
  const clash = conflicts(timed, slot);
  const slotStart = minutesOf(slot);

  return (
    <PopupModal open onClose={onClose} maxWidth={820} align="top">
      <h3 style={{ margin: '0 0 14px', color: 'var(--heading)' }}>Schedule request</h3>
      {req === undefined && <div className="empty-state">Loading…</div>}
      {req === null && <div className="empty-state">{error || 'This request is no longer there.'}</div>}
      {req && (
        <div className="srr">
          <div>
            <div className="srr-who">{req.companies?.company_name || 'Subcontractor'}</div>
            <div className="srr-soft">{EVENT_TYPE_LABELS[req.event_type] || req.event_type} · {req.jobs ? subPortalJobHeading(req.jobs) : 'General (not tied to a project)'}</div>
            <p className="srr-label">Asked for</p>
            <p className="srr-value">{when(req.requested_date, req.requested_time)}</p>
            {req.description && (<><p className="srr-label">About</p><p className="srr-value">{req.description}</p></>)}
            {req.status === 'suggested' && (<><p className="srr-label">You suggested, waiting on their answer</p><p className="srr-value">{when(req.suggested_date, req.suggested_time)}</p></>)}
            {!open && <p className="srr-value"><b>{req.status === 'approved' ? 'Approved. It is on the calendar.' : 'Declined.'}</b></p>}

            {open && !mode && (
              <div className="srr-actions">
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => send('resolve_schedule_request', { target_request_id: req.id, approve: true })}>
                  {req.status === 'suggested' ? 'Approve their original time' : 'Approve'}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => { setMode('suggest'); setForm(f => ({ ...f, date: viewing })); }}>Suggest another time</button>
                <button type="button" className="btn btn-sm btn-danger" onClick={() => setMode('decline')}>Decline</button>
              </div>
            )}
            {open && mode && (
              <form onSubmit={e => {
                e.preventDefault();
                if (mode === 'suggest') send('suggest_schedule_time', { target_request_id: req.id, date_in: form.date, time_in: form.time || null, staff_note_in: form.note.trim() || null });
                else send('resolve_schedule_request', { target_request_id: req.id, approve: false, staff_note_in: form.note.trim() || null });
              }}>
                {mode === 'suggest' && (
                  <div className="two-col">
                    <div><label htmlFor="srrDate">New date</label><input id="srrDate" type="date" required min={isoOf(new Date())} value={form.date} onChange={e => { setForm(f => ({ ...f, date: e.target.value })); if (e.target.value) setViewing(e.target.value); }} /></div>
                    <div><label htmlFor="srrTime">New time</label><input id="srrTime" type="time" step={900} value={form.time} onChange={e => setForm(f => ({ ...f, time: e.target.value }))} /></div>
                  </div>
                )}
                <label htmlFor="srrNote" style={{ marginTop: 8 }}>{mode === 'suggest' ? 'Note to them (optional)' : 'Reason (optional, they will see it)'}</label>
                <textarea id="srrNote" rows={2} value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
                <div className="srr-actions">
                  <button type="submit" className={`btn btn-sm ${mode === 'suggest' ? 'btn-primary' : 'btn-danger'}`} disabled={busy}>{busy ? 'Sending…' : mode === 'suggest' ? 'Send suggestion' : 'Decline request'}</button>
                  <button type="button" className="btn btn-sm" onClick={() => setMode(null)}>Back</button>
                </div>
              </form>
            )}
            {open && <p className="srr-soft" style={{ marginTop: 10 }}>They are notified of your answer.</p>}
            {error && <div className="error-text" role="alert">{error}</div>}
          </div>

          <div className="srr-day">
            <div className="srr-nav">
              <button type="button" className="btn btn-sm" onClick={() => shift(-1)} aria-label="Previous day">‹</button>
              <b>{longDay(viewing)}</b>
              <button type="button" className="btn btn-sm" onClick={() => shift(1)} aria-label="Next day">›</button>
            </div>
            {!agenda && <div className="empty-state">Loading your day…</div>}
            {agenda && (
              <>
                {agenda.failed && <div className="error-text">Part of your calendar did not load, so this day may be incomplete.</div>}
                {slotStart !== null && <div className={`srr-check ${clash.length ? 'busy' : ''}`}>{clash.length ? `Overlaps ${clash.length === 1 ? 'something' : `${clash.length} things`} at ${clock(slotStart)}` : `Nothing else at ${clock(slotStart)}`}</div>}
                {agenda.items.allDay.map(i => <div key={i.key} className={`srr-item ${i.kind}`}><span className="srr-time">All day</span>{i.title}</div>)}
                <div className="srr-hours">
                  {hourRange(timed, slot).map(h => (
                    <div key={h} className="srr-hour">
                      <span className="srr-time">{clock(h * 60).replace(':00', '')}</span>
                      <div className="srr-slot">
                        {slotStart !== null && Math.floor(slotStart / 60) === h && <div className="srr-item asked">{mode === 'suggest' || req.status === 'suggested' ? 'Suggested' : 'Requested'} {clock(slotStart)}</div>}
                        {timed.filter(t => Math.floor(t.start / 60) === h).map(t => <div key={t.key} className={`srr-item ${t.kind}`}>{clock(t.start)} · {t.title}</div>)}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
            <Link href={appHref('calendar')} className="srr-soft">Open the full calendar</Link>
          </div>
        </div>
      )}
      <style jsx global>{`
        .srr{ display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 22px; }
        @media (max-width: 700px){ .srr{ grid-template-columns: 1fr; } }
        .srr-who{ font-size: 18px; font-weight: 700; color: var(--heading); }
        .srr-soft{ font-size: 12px; color: var(--ink-soft); }
        .srr-label{ font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--ink-soft); margin: 14px 0 3px; }
        .srr-value{ font-size: 14px; color: var(--heading); margin: 0; white-space: pre-wrap; }
        .srr-actions{ display: flex; gap: 8px; flex-wrap: wrap; margin-top: 16px; }
        .srr-day{ border: 1px solid var(--line); border-radius: 8px; padding: 12px; min-width: 0; }
        .srr-nav{ display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; font-size: 13px; }
        .srr-check{ font-size: 12px; font-weight: 600; color: #3a6b45; margin-bottom: 8px; }
        .srr-check.busy{ color: #a13f3f; }
        .srr-hours{ max-height: 340px; overflow-y: auto; margin: 6px 0 8px; }
        .srr-hour{ display: flex; gap: 8px; border-top: 1px solid var(--line); min-height: 28px; padding: 3px 0; }
        .srr-time{ flex-shrink: 0; width: 52px; font-size: 10.5px; color: var(--ink-soft); }
        .srr-slot{ flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
        .srr-item{ font-size: 12px; padding: 3px 7px; border-radius: 4px; background: var(--panel); color: var(--ink); overflow-wrap: anywhere; }
        .srr-item .srr-time{ display: inline-block; }
        .srr-item.blackout{ color: #a13f3f; }
        .srr-item.asked{ background: transparent; border: 1.5px dashed var(--gold, #9B773D); font-weight: 700; }
      `}</style>
    </PopupModal>
  );
}
