'use client';
import { useState } from 'react';
import SubShell, { useSub } from './SubShell';
import { Section, Rows, Row, Dialog, useConfirm } from './ui';
import { agendaRow } from './Today';
import { jobLine } from './names';
import { agenda, onDay, monthWeeks, isoDay, parseDay } from '../../lib/sub/logic';
import { fmtDay, fmtDayLong, fmtDayFull, fmtTime } from '../../lib/sub/i18n';
import { SUB_EVENT_TYPE_LABELS, SUB_UNRESTRICTED_EVENT_TYPES } from '../../lib/constants';
import { supabase } from '../../lib/supabaseClient';

const NO_PROJECT = 'none';
const GENERAL_TYPES = ['meeting', 'other'];

function RequestDialog({ defaultDate, onClose }) {
  const { t, tOr, company, jobs, workOrders, reload } = useSub();
  const [form, setForm] = useState({ type: 'meeting', job: '', what: '', date: defaultDate, time: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const awarded = new Set(workOrders.filter(w => ['accepted', 'completed', 'invoiced', 'paid'].includes(w.status)).map(w => w.job_id));
  const choices = Object.values(jobs).filter(j => SUB_UNRESTRICTED_EVENT_TYPES.includes(form.type) || awarded.has(j.id));
  // A meeting or "other" request does not have to be about a project.
  const general = GENERAL_TYPES.includes(form.type);
  const job = general && form.job === NO_PROJECT ? NO_PROJECT
    : choices.some(j => j.id === form.job) ? form.job
    : choices.length === 1 && !general ? choices[0].id
    : general && !choices.length ? NO_PROJECT : '';
  const canSend = general || choices.length > 0;
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function send(e) {
    e.preventDefault();
    if (!job || !form.date) { setError(t('needProject')); return; }
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc('request_schedule_event', {
      target_company_id: company.id, target_job_id: job === NO_PROJECT ? null : job, event_type_in: form.type,
      description_in: form.what.trim() || null, requested_date_in: form.date, requested_time_in: form.time || null,
    });
    setBusy(false);
    if (err) { setError(err.message); return; }
    reload();
    onClose();
  }

  return (
    <Dialog title={t('requestTitle')} onClose={onClose}>
      <p className="sb-muted sb-small">{t('requestHelp')}</p>
      <form onSubmit={send} noValidate>
        <label htmlFor="rqType">{t('kind')}</label>
        <select id="rqType" value={form.type} onChange={e => set('type', e.target.value)}>
          {Object.entries(SUB_EVENT_TYPE_LABELS).map(([k, label]) => <option key={k} value={k}>{tOr(`event_${k}`, label)}</option>)}
        </select>
        <label htmlFor="rqJob">{t('project')}</label>
        <select id="rqJob" value={job} onChange={e => set('job', e.target.value)}>
          <option value="" disabled>{canSend ? t('pickProject') : t('noProjects')}</option>
          {general && <option value={NO_PROJECT}>{t('noProjectOption')}</option>}
          {choices.map(j => <option key={j.id} value={j.id}>{jobLine(j, t)}</option>)}
        </select>
        <label htmlFor="rqWhat">{t('whatFor')}</label>
        <textarea id="rqWhat" value={form.what} onChange={e => set('what', e.target.value)} />
        <div className="sb-two">
          <div><label htmlFor="rqDate">{t('date')}</label><input id="rqDate" type="date" value={form.date} onChange={e => set('date', e.target.value)} /></div>
          <div><label htmlFor="rqTime">{t('timeOptional')}</label><input id="rqTime" type="time" step={900} value={form.time} onChange={e => set('time', e.target.value)} /></div>
        </div>
        {error && <p className="sb-error" role="alert">{error}</p>}
        <div className="sb-actions">
          <button type="submit" className="sb-btn primary" disabled={busy || !canSend}>{busy ? t('sending') : t('sendRequest')}</button>
          <button type="button" className="sb-btn" onClick={onClose}>{t('cancel')}</button>
        </div>
      </form>
    </Dialog>
  );
}

// The office's other time, waiting for a yes or no.
function Suggestion({ request }) {
  const { t, lang, reload } = useSub();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const when = [fmtDayFull(lang, request.suggested_date), request.suggested_time ? fmtTime(lang, request.suggested_time) : null].filter(Boolean).join(', ');

  async function answer(accept) {
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc('answer_schedule_suggestion', { target_request_id: request.id, accept });
    setBusy(false);
    if (err) { setError(err.message); return; }
    reload();
  }

  return (
    <>
      <p><strong>{t('suggestedTime', { when })}</strong></p>
      <div className="sb-actions">
        <button type="button" className="sb-btn primary" disabled={busy} onClick={() => answer(true)}>{t('acceptTime')}</button>
        <button type="button" className="sb-btn" disabled={busy} onClick={() => answer(false)}>{t('declineTime')}</button>
      </div>
      {error && <p className="sb-error" role="alert">{error}</p>}
    </>
  );
}

function Away() {
  const { t, lang, role, company, away, reload } = useSub();
  const today = isoDay(new Date());
  const [form, setForm] = useState({ start: '', end: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, confirmNode] = useConfirm(t);
  const upcoming = away.filter(a => a.end_date >= today);
  const range = a => `${fmtDayFull(lang, a.start_date)}${a.end_date !== a.start_date ? ` ${t('through', { date: fmtDayFull(lang, a.end_date) })}` : ''}`;

  async function add(e) {
    e.preventDefault();
    if (!form.start) return;
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc('add_sub_unavailability', { target_company_id: company.id, start_in: form.start, end_in: form.end || form.start, reason_in: form.reason.trim() || null });
    setBusy(false);
    if (err) { setError(err.message); return; }
    setForm({ start: '', end: '', reason: '' });
    reload();
  }

  async function remove(row) {
    if (!(await confirm(range(row), t('remove')))) return;
    const { error: err } = await supabase.rpc('remove_sub_unavailability', { target_id: row.id });
    if (err) { setError(err.message); return; }
    reload();
  }

  return (
    <Section title={t('blackoutTitle')}>
      <p className="sb-muted sb-small" style={{ marginTop: 8 }}>{t('blackoutHelp')}</p>
      <Rows empty={t('blackoutNone')} items={upcoming.map(a => (
        <li key={a.id} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <div style={{ flex: 1 }}><Row title={range(a)} meta={a.reason} /></div>
          {role === 'admin' && <button type="button" className="sb-btn small" onClick={() => remove(a)}>{t('remove')}</button>}
        </li>
      ))} />
      {role === 'admin' && (
        <form onSubmit={add}>
          <div className="sb-two">
            <div><label htmlFor="awFrom">{t('from')}</label><input id="awFrom" type="date" min={today} value={form.start} onChange={e => setForm(f => ({ ...f, start: e.target.value }))} required /></div>
            <div><label htmlFor="awTo">{t('to')}</label><input id="awTo" type="date" min={form.start || today} value={form.end} onChange={e => setForm(f => ({ ...f, end: e.target.value }))} /></div>
          </div>
          <label htmlFor="awWhy">{t('note')}</label>
          <input id="awWhy" value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} />
          <div className="sb-actions"><button type="submit" className="sb-btn" disabled={busy || !form.start}>{busy ? t('saving') : t('markUnavailable')}</button></div>
        </form>
      )}
      {error && <p className="sb-error" role="alert">{error}</p>}
      {confirmNode}
    </Section>
  );
}

function Schedule() {
  const sub = useSub();
  const { t, tOr, lang, phases, events, requests, away, jobs } = sub;
  const now = new Date();
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [picked, setPicked] = useState(null);
  const [asking, setAsking] = useState(false);
  const todayIso = isoDay(now);
  const step = n => { setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1)); setPicked(null); };
  const awayOn = iso => away.some(a => a.start_date <= iso && a.end_date >= iso);

  const list = picked
    ? agenda({ today: picked, phases, events, requests, days: 0 })
    : agenda({ today: now, phases, events, requests, days: 90 });
  // A request for a past day is not in the agenda, but the day still shows it.
  const monthName = month.toLocaleDateString(lang === 'es' ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' });

  return (
    <>
      <h1 className="sb-title">{t('scheduleTitle')}</h1>
      <div className="sb-actions" style={{ marginTop: 0 }}><button type="button" className="sb-btn primary" onClick={() => setAsking(true)}>{t('askDate')}</button></div>
      <div className="sb-cal-head">
        <button type="button" className="sb-btn small" onClick={() => step(-1)} aria-label={t('prevMonth')}>‹</button>
        <strong aria-live="polite">{monthName}</strong>
        <button type="button" className="sb-btn small" onClick={() => step(1)} aria-label={t('nextMonth')}>›</button>
      </div>
      <div className="sb-cal">
        {monthWeeks(month)[0].map(d => <div key={d.getDay()} aria-hidden="true">{fmtDay(lang, d, { weekday: 'narrow' })}</div>)}
        {monthWeeks(month).flat().map(d => {
          const iso = isoDay(d);
          const on = onDay(d, { phases, events, requests });
          const count = on.phases.length + on.events.length + on.requests.length;
          return (
            <button key={iso} type="button" className={`${d.getMonth() !== month.getMonth() ? 'out' : ''} ${iso === todayIso ? 'today' : ''}`}
              aria-pressed={picked === iso} aria-label={`${fmtDayLong(lang, d)}${count ? ` (${count})` : ''}`} onClick={() => setPicked(picked === iso ? null : iso)}>
              {d.getDate()}
              <span className="sb-marks" aria-hidden="true">
                {on.phases.length > 0 && <i className="phase" />}
                {on.events.length > 0 && <i />}
                {on.requests.length > 0 && <i className="req" />}
                {awayOn(iso) && <i className="away" />}
              </span>
            </button>
          );
        })}
      </div>

      <Section title={picked ? t('onThisDay', { date: fmtDay(lang, picked) }) : t('comingUp')} action={picked ? <button type="button" className="sb-link" onClick={() => setPicked(null)}>{t('showAll')}</button> : null}>
        <Rows empty={picked ? t('nothingThatDay') : t('nothingScheduled')} items={list.map(a => agendaRow(a, sub))} />
      </Section>

      {requests.length > 0 && (
        <Section title={t('myRequests')}>
          <Rows items={[...requests].sort((a, b) => (b.status === 'suggested') - (a.status === 'suggested')).slice(0, 10).map(r => (
            <li key={r.id}><Row title={[tOr(`event_${r.event_type}`, t('event_other')), r.description].filter(Boolean).join(': ')}
              meta={[fmtDayFull(lang, r.requested_date), r.requested_time ? fmtTime(lang, r.requested_time) : null, !r.job_id ? t('noProjectOption') : jobs[r.job_id] ? jobLine(jobs[r.job_id], t) : null].filter(Boolean).join(' · ')}
              state={tOr(`req_${r.status}`, r.status)} tone={r.status === 'approved' ? 'green' : r.status === 'declined' ? 'red' : 'amber'} />
              {r.staff_note && <p className="sb-pre sb-muted sb-small">{r.staff_note}</p>}
              {r.status === 'suggested' && <Suggestion request={r} />}
            </li>
          ))} />
        </Section>
      )}

      <Away />
      {asking && <RequestDialog defaultDate={picked && parseDay(picked) >= parseDay(now) ? picked : todayIso} onClose={() => setAsking(false)} />}
    </>
  );
}

export default function ScheduleScreen() {
  return <SubShell active="schedule"><Schedule /></SubShell>;
}
