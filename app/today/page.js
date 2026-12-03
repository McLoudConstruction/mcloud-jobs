'use client';
// The home screen of the new layout: one sentence, the numbers behind it, then
// what needs you, with today's calendar and the weather beside it.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { useRequireAuth } from '../../lib/useAuth';
import { canAccessPath } from '../../lib/permissions';
import AppShell from '../../components/AppShell';
import { useCompanyForecast } from '../../components/dashboard/WeatherWidgets';
import { ActionLink, NotNow, MarkSent } from '../../components/v2/NextAction';
import Lede from '../../components/v2/Lede';
import SectionHead from '../../components/v2/SectionHead';
import { useBoard } from '../../lib/useBoard';
import { needsYou } from '../../lib/nextUp';
import { leadRows } from '../../lib/jobBoard';
import LaterButton from '../../components/v2/LaterButton';
import { dueInquiries, putOffInquiries, dayLabel } from '../../lib/later';
import { unsnooze } from '../../lib/jobBoardData';
import { notify } from '../../lib/dialogs';
import { todayLede, plural } from '../../lib/ledes';
import { appHref, jobHref } from '../../lib/links';
import { eventDetails } from '../../lib/eventDetails';
import { fmtMoney } from '../../lib/format';
import { projectNumber } from '../../lib/constants';
import { companyPlace } from '../../lib/names';
import LoadingScreen from '../../components/LoadingScreen';

const SHOWN = 5;
const DAYS = 3;

function timeLabel(value) {
  if (!value) return '';
  const [h, m] = String(value).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const weekday = day => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
const forecastDay = at => new Date(at).toLocaleDateString('en-US', { weekday: 'short' });
const isWet = d => d.pop >= 40;
const sky = d => (isWet(d) ? (/snow/i.test(d.condition || '') ? 'snow' : 'rain') : d.windMph >= 20 ? 'wind' : 'dry');

function Weather({ weather }) {
  const days = (weather.forecast?.daily || []).slice(0, 5);
  const wet = days.filter(isWet).map(d => new Date(d.at).toLocaleDateString('en-US', { weekday: 'long' }));
  return (
    <section aria-labelledby="today-weather">
      <SectionHead id="today-weather" title="Weather">
        <Link href={appHref('weatherRisk')} className="lt-sh-link">Risk on scheduled work</Link>
      </SectionHead>
      {weather.loading && <div className="lt-empty">Loading the forecast…</div>}
      {!weather.loading && weather.error && <div className="lt-empty">{weather.error}</div>}
      {days.length > 0 && (
        <>
          <p style={{ fontSize: 14, margin: '12px 0 0' }}>
            {wet.length ? `Rain or snow is likely ${wet.length === 1 ? wet[0] : `${wet.slice(0, -1).join(', ')} and ${wet.at(-1)}`}.` : 'Rain is unlikely over the next five days.'}
          </p>
          <div className="lt-forecast">
            {days.map(d => (
              <div key={d.at}>{forecastDay(d.at)}<b>{d.maxF}°</b><span className={isWet(d) ? 'wet' : ''}>{sky(d)}</span></div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export default function TodayPage() {
  const { session, loading, role } = useRequireAuth();
  const canJobs = !!role && canAccessPath(role, '/jobs');
  const canMoney = !!role && canAccessPath(role, '/financials');
  const { data, rows, error, reload, today } = useBoard(canJobs ? session : null);
  const weather = useCompanyForecast();
  const [all, setAll] = useState(false);
  const [events, setEvents] = useState(null);

  useEffect(() => {
    if (!session) return;
    supabase.from('schedule_events').select('id, job_id, opportunity_id, event_type, description, event_date, event_time')
      .gte('event_date', today).lte('event_date', addDays(today, DAYS - 1)).order('event_date').order('event_time')
      .then(({ data: found }) => setEvents(found || []));
  }, [session, today]);

  if (loading || !session) return <LoadingScreen />;

  const jobsById = new Map((data?.jobs || []).map(j => [j.id, j]));
  const builder = !!data?.settings?.feature_estimate_builder;
  // Chat and website leads that nobody has contacted yet.
  const leads = dueInquiries(leadRows(data?.opportunities), today)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const needs = rows ? needsYou(rows) : [];
  const list = [
    ...needs.filter(r => r.step.urgency >= 90).map(r => ({ row: r })),
    ...leads.map(lead => ({ lead })),
    ...needs.filter(r => r.step.urgency < 90).map(r => ({ row: r })),
  ];
  // Everything put off, soonest first.
  const putOff = [
    ...(rows || []).flatMap(row => row.later.map(l => ({
      id: `${row.id}-${l.key}`, until: l.until, text: l.step.sentence, who: [row.job.customer_name, companyPlace(row.job)].filter(Boolean).join(' · ') || 'Open job', href: jobHref(row.id),
      back: () => unsnooze(row.id, l.key),
    }))),
    ...putOffInquiries(leadRows(data?.opportunities), today).map(o => ({
      id: o.id, until: o.snoozed_until, text: `${o.contact_name || o.company || 'Someone'} asked about ${o.project || 'a project'}.`, who: 'Open lead', href: appHref('leads', { lead: o.id }),
      back: () => putOffLead(o.id, null),
    })),
  ].sort((a, b) => a.until.localeCompare(b.until));
  async function putOffLead(id, until) {
    const { error: failed } = await supabase.from('opportunities').update({ snoozed_until: until }).eq('id', id);
    if (failed) throw new Error(failed.message);
    reload();
  }
  const openInvoices = (data?.invoices || []).filter(i => i.status === 'sent').reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  const waiting = (rows || []).filter(r => r.view === 'waiting');
  const waitingValue = waiting.reduce((sum, r) => sum + r.value, 0);
  const count = view => (rows || []).filter(r => r.view === view).length;
  const stats = [
    { label: 'Waiting on clients', value: fmtMoney(waitingValue), sub: plural(waiting.length, 'estimate'), href: appHref('jobs', { view: 'waiting' }) },
    canMoney && { label: 'Open invoices', value: fmtMoney(openInvoices), sub: openInvoices ? 'sent, not paid' : 'nothing owed', href: '/financials/receivable' },
    { label: 'In progress', value: count('progress'), sub: count('progress') === 1 ? 'job' : 'jobs', href: appHref('jobs', { view: 'progress' }) },
    { label: 'Closing out', value: count('closing'), sub: count('closing') === 1 ? 'job' : 'jobs', href: appHref('jobs', { view: 'closing' }) },
  ].filter(Boolean);
  const days = Array.from({ length: DAYS }, (_, i) => addDays(today, i));

  const need = (item, index) => {
    if (item.lead) {
      const lead = item.lead;
      return (
        <li key={lead.id} className="lt-need">
          <span className="lt-index">{String(index + 1).padStart(2, '0')}</span>
          <span className="lt-kind blue">New lead</span>
          <div>
            <p>{lead.contact_name || lead.company || 'Someone'} asked about {lead.project || 'a project'}.</p>
            <small>{[lead.source && `From ${lead.source}`, lead.created_at && new Date(lead.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })].filter(Boolean).join(' · ')}</small>
          </div>
          <div className="lt-actions">
            <Link className={`v2-btn ${index === 0 ? 'v2-primary' : ''}`} href={appHref('leads', { lead: lead.id })}>Open lead</Link>
            <LaterButton today={today} what={`${lead.contact_name || lead.company || 'Someone'} asked about ${lead.project || 'a project'}.`} onPick={until => putOffLead(lead.id, until)} failed="Make sure migration 214 has been run." />
          </div>
        </li>
      );
    }
    const { row } = item;
    return (
      <li key={row.id} className="lt-need">
        <span className="lt-index">{String(index + 1).padStart(2, '0')}</span>
        <span className={`lt-kind ${row.step.tone}`}>{row.step.status}</span>
        <div>
          <p>{row.step.sentence}</p>
          <small>
            <Link href={jobHref(row.id)}>{[row.job.customer_name, projectNumber(row.job) && `#${projectNumber(row.job)}`].filter(Boolean).join(' · ') || 'Open job'}</Link>
            {row.job.project_address || companyPlace(row.job) ? ` · ${row.job.project_address || companyPlace(row.job)}` : ''}
          </small>
        </div>
        <div className="lt-actions">
          <ActionLink job={row.job} step={row.step} builder={builder} primary={index === 0} />
          <MarkSent job={row.job} step={row.step} today={today} onDone={reload} />
          <NotNow job={row.job} step={row.step} today={today} email={session.user.email} onDone={reload} />
        </div>
      </li>
    );
  };

  return (
    <AppShell>
      <div className="container lt">
        <div className="lt-head">
          <h1 className="lt-title">Today</h1>
          <div className="lt-eyebrow">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</div>
        </div>

        {error && <div className="lt-error" role="alert"><span>{error}</span><button type="button" className="v2-btn" onClick={reload}>Try again</button></div>}
        {data?.missing?.length > 0 && <div className="lt-note">Some details are not available yet ({data.missing.map(m => m.name.replace(/_/g, ' ')).join(', ')}). A database update may still need to be run.</div>}

        {canJobs && rows && (
          <>
            <Lede parts={todayLede({ needs: list.length, waitingValue, waitingCount: waiting.length, openInvoices: canMoney ? openInvoices : null, inProgress: count('progress'), closing: count('closing') })} />
            <div className="lt-strip">
              {stats.map(s => (
                <Link key={s.label} href={s.href}>
                  <span className="lt-eyebrow">{s.label}</span>
                  <span className="lt-v">{s.value}</span>
                  <small>{s.sub}</small>
                </Link>
              ))}
            </div>
          </>
        )}

        <div className="lt-columns">
          <section aria-labelledby="today-needs">
            {canJobs && (
              <>
                <SectionHead id="today-needs" title="Needs you" count={rows ? list.length : null}><span className="lt-sub">Most urgent first</span></SectionHead>
                {!rows && !error && <div className="lt-empty">Loading…</div>}
                {rows && !list.length && <div className="lt-empty">Nothing is waiting on you.</div>}
                <ol className="lt-needs">{list.slice(0, all ? list.length : SHOWN).map(need)}</ol>
                {list.length > SHOWN && <button type="button" className="lt-text" onClick={() => setAll(v => !v)}>{all ? 'Show fewer' : `Show ${list.length - SHOWN} more`}</button>}
                {putOff.length > 0 && (
                  <details style={{ marginTop: 18 }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 14, padding: '8px 0' }}>Coming back later ({putOff.length})</summary>
                    {putOff.map(item => (
                      <div key={item.id} style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid var(--line)' }}>
                        <div style={{ minWidth: 0, fontSize: 13.5 }}>
                          <b>{dayLabel(item.until)}</b> {item.text}
                          <div><Link href={item.href} style={{ fontSize: 12.5, color: 'var(--ink-soft)', textDecoration: 'underline' }}>{item.who}</Link></div>
                        </div>
                        <button type="button" className="v2-link" style={{ flex: '0 0 auto' }} onClick={() => item.back().then(reload).catch(err => notify(`Not brought back: ${err.message}`))}>Bring back</button>
                      </div>
                    ))}
                  </details>
                )}
              </>
            )}
          </section>

          <div>
            <section aria-labelledby="today-calendar">
              <SectionHead id="today-calendar" title="On the calendar"><Link href={appHref('calendar')} className="lt-sh-link">Open calendar</Link></SectionHead>
              {days.map((day, i) => {
                const found = (events || []).filter(e => e.event_date === day);
                return (
                  <div key={day} className="lt-day">
                    <span>{i === 0 ? 'Today' : weekday(day)}</span>
                    <div>
                      {!events ? '…' : !found.length ? <span className="lt-muted">Open</span> : found.map(e => {
                        const job = jobsById.get(e.job_id);
                        const { heading, address, note } = eventDetails(e, job, (data?.opportunities || []).find(o => o.id === e.opportunity_id));
                        return (
                          <Link key={e.id} href={job ? jobHref(job.id, 'schedule') : appHref('calendar')}>
                            <b>{[timeLabel(e.event_time), heading].filter(Boolean).join(' · ')}</b>
                            <small>{[address, note].filter(Boolean).join(' · ')}</small>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </section>
            <Weather weather={weather} />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
