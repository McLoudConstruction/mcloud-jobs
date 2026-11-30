'use client';
// The home screen of the new layout: what needs you, today's calendar, weather
// and the money still open.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { useRequireAuth } from '../../lib/useAuth';
import { canAccessPath } from '../../lib/permissions';
import AppShell from '../../components/AppShell';
import { useCompanyForecast, WeatherRibbon } from '../../components/dashboard/WeatherWidgets';
import { ActionLink, NotNow } from '../../components/v2/NextAction';
import { useBoard } from '../../lib/useBoard';
import { needsYou } from '../../lib/nextUp';
import { leadRows } from '../../lib/jobBoard';
import { appHref, jobHref } from '../../lib/links';
import { fmtMoney } from '../../lib/format';
import { EVENT_TYPE_LABELS } from '../../lib/constants';

const SHOWN = 8;

function timeLabel(value) {
  if (!value) return '';
  const [h, m] = String(value).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export default function TodayPage() {
  const { session, loading, role } = useRequireAuth();
  const canJobs = !!role && canAccessPath(role, '/jobs');
  const canMoney = !!role && canAccessPath(role, '/financials');
  const { data, rows, error, reload, today } = useBoard(canJobs ? session : null);
  const weather = useCompanyForecast();
  const [all, setAll] = useState(false);
  const [events, setEvents] = useState([]);

  useEffect(() => {
    if (!session) return;
    supabase.from('schedule_events').select('id, job_id, event_type, description, event_date, event_time').eq('event_date', today).order('event_time')
      .then(({ data: found }) => setEvents(found || []));
  }, [session, today]);

  if (loading || !session) return null;

  const jobsById = new Map((data?.jobs || []).map(j => [j.id, j]));
  const builder = !!data?.settings?.feature_estimate_builder;
  // Chat and website leads that nobody has contacted yet.
  const leads = leadRows(data?.opportunities).filter(o => o.stage === 'prospecting' && (Date.now() - Date.parse(o.created_at)) < 30 * 86400000)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const needs = rows ? needsYou(rows) : [];
  const cards = [
    ...needs.filter(r => r.step.urgency >= 90).map(r => ({ row: r })),
    ...leads.map(lead => ({ lead })),
    ...needs.filter(r => r.step.urgency < 90).map(r => ({ row: r })),
  ];
  const visits = events.map(e => ({ key: e.id, time: e.event_time, title: EVENT_TYPE_LABELS[e.event_type] || String(e.event_type || 'visit').replace(/_/g, ' '), detail: e.description, job: jobsById.get(e.job_id) }));
  const openInvoices = (data?.invoices || []).filter(i => i.status === 'sent').reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  const waitingValue = (rows || []).filter(r => r.view === 'waiting').reduce((sum, r) => sum + r.value, 0);
  const count = view => (rows || []).filter(r => r.view === view).length;
  const stats = [
    { label: 'Waiting on clients', value: fmtMoney(waitingValue), sub: `${count('waiting')} ${count('waiting') === 1 ? 'estimate' : 'estimates'}`, href: appHref('jobs', { view: 'waiting' }) },
    canMoney && { label: 'Open invoices', value: fmtMoney(openInvoices), sub: 'Sent, not paid', href: '/financials/receivable' },
    { label: 'In progress', value: count('progress'), sub: 'Jobs under way', href: appHref('jobs', { view: 'progress' }) },
    { label: 'Closing out', value: count('closing'), sub: 'Punch or final payment', href: appHref('jobs', { view: 'closing' }) },
  ].filter(Boolean);

  return (
    <AppShell>
      <div className="container">
        <div className="v2-head">
          <div>
            <div className="v2-kicker tan">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
            <h1 className="v2-title">Today</h1>
          </div>
          <Link href={appHref('dashboard')} className="v2-link">All the numbers</Link>
        </div>

        {error && <div className="v2-error" role="alert"><span>{error}</span><button type="button" className="v2-btn" onClick={reload}>Try again</button></div>}
        {data?.missing?.length > 0 && <div className="v2-note">Some details are not available yet ({data.missing.map(m => m.name.replace(/_/g, ' ')).join(', ')}). A database update may still need to be run.</div>}

        <div className="v2-today">
          <section aria-label="Needs you">
            <h2 className="v2-h2">Needs you{rows ? ` · ${cards.length}` : ''}</h2>
            {!rows && !error && canJobs && [0, 1, 2].map(i => <div key={i} className="v2-skeleton" />)}
            {(rows || !canJobs) && !cards.length && <div className="v2-panel v2-empty">Nothing is waiting on you.</div>}
            {cards.slice(0, all ? cards.length : SHOWN).map(card => (card.lead ? (
              <article key={card.lead.id} className="v2-panel v2-need">
                <div className="v2-need-top"><span className="v2-pill green">New lead</span><span className="v2-muted">{card.lead.source || card.lead.project_type || ''}</span></div>
                <p>{card.lead.contact_name || card.lead.company || 'Someone'} asked about {card.lead.project || 'a project'}.</p>
                <div className="v2-need-actions">
                  <Link className="v2-btn" href="/sales">Open lead</Link>
                </div>
              </article>
            ) : (
              <article key={card.row.id} className="v2-panel v2-need">
                <div className="v2-need-top">
                  <span className={`v2-pill ${card.row.step.tone}`}>{card.row.step.status}</span>
                  <Link href={jobHref(card.row.id)} className="v2-muted">{card.row.job.job_type || card.row.job.project_address || 'Open job'}</Link>
                </div>
                <p>{card.row.step.sentence}</p>
                <div className="v2-muted">{card.row.job.customer_name}{card.row.job.project_address ? ` · ${card.row.job.project_address}` : ''}</div>
                <div className="v2-need-actions">
                  <ActionLink job={card.row.job} step={card.row.step} builder={builder} primary={card === cards[0]} />
                  <NotNow job={card.row.job} step={card.row.step} today={today} email={session.user.email} onDone={reload} />
                </div>
              </article>
            )))}
            {cards.length > SHOWN && <button type="button" className="v2-btn v2-wide" onClick={() => setAll(v => !v)}>{all ? 'Show fewer' : `Show all ${cards.length}`}</button>}
          </section>

          <div className="v2-today-side">
            {canJobs && (
              <div className="v2-stats">
                {stats.map(s => (
                  <Link key={s.label} href={s.href} className="v2-panel v2-stat">
                    <span className="v2-kicker">{s.label}</span>
                    <b>{rows ? s.value : '…'}</b>
                    <small>{s.sub}</small>
                  </Link>
                ))}
              </div>
            )}
            <div className="v2-panel">
              <h3>On the calendar</h3>
              {!visits.length && <div className="v2-muted">Nothing booked today.</div>}
              {visits.map(v => (
                <Link key={v.key} className="v2-visit" href={v.job ? jobHref(v.job.id, 'schedule') : appHref('calendar')}>
                  <span>{timeLabel(v.time) || 'Any time'}</span>
                  <div><b>{v.title}</b><small>{[v.job?.customer_name, v.detail || v.job?.project_address].filter(Boolean).join(' · ')}</small></div>
                </Link>
              ))}
              <Link href={appHref('calendar')} className="v2-link">Open calendar</Link>
            </div>
            <div className="v2-panel v2-weather">
              <WeatherRibbon forecast={weather.forecast} loading={weather.loading} error={weather.error} />
              <Link href={appHref('weatherRisk')} className="v2-link">Weather risk on scheduled work</Link>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
