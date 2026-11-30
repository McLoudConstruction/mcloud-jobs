'use client';
// Every lead and job in one list or board, with a view for each part of the work
// and the next step on each row.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useStaffAuth } from '../../lib/staffAuthContext';
import { canAccessPath } from '../../lib/permissions';
import { useLeadDesk } from '../leads/useLeadDesk';
import LeadsSection, { LeadFollowUps } from '../leads/LeadsSection';
import ManualRouteBuilderModal from '../ManualRouteBuilderModal';
import { leadName } from '../../lib/leads';
import { useRequireAuth } from '../../lib/useAuth';
import AppShell from '../AppShell';
import { ActionLink } from './NextAction';
import JobsMap from './JobsMap';
import { useBoard } from '../../lib/useBoard';
import { VIEWS, filterRows, sortRows, viewCounts, leadRows } from '../../lib/jobBoard';
import { stageLabel } from '../../lib/redesign/stages';
import { appHref, jobHref } from '../../lib/links';
import { fmtMoney } from '../../lib/format';

const BOARD_VIEWS = ['leads', 'walkthroughs', 'estimating', 'waiting', 'approved', 'progress', 'closing'];

function ago(value, today) {
  if (!value) return '';
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${String(value).slice(0, 10)}T00:00:00Z`)) / 86400000);
  if (days <= 0) return 'Today';
  return days < 60 ? `${days}d` : new Date(value).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export default function JobsBoard() {
  const { session, loading } = useRequireAuth();
  const router = useRouter();
  const { data, rows, error, reload, today } = useBoard(session);
  const [view, setView] = useState('all');
  const [layout, setLayout] = useState('list');
  const [search, setSearch] = useState('');

  const params = useSearchParams();
  const wantedView = params.get('view');
  const wantedLead = params.get('lead');
  const wantsNew = params.get('new') === '1';
  const { role } = useStaffAuth() || {};
  const canManage = canAccessPath(role, '/sales');
  const [routeOpen, setRouteOpen] = useState(false);
  const desk = useLeadDesk(data?.opportunities || [], reload);

  useEffect(() => { if (VIEWS.some(v => v.key === wantedView)) setView(wantedView); }, [wantedView]);
  // A link to one lead, or to a new one, is used once and then cleared so the
  // same link works again.
  useEffect(() => {
    if (!wantedLead && !wantsNew) return;
    if (wantedLead) desk.open(wantedLead); else desk.create();
    window.history.replaceState(null, '', wantedView ? `?view=${wantedView}` : window.location.pathname);
  }, [wantedLead, wantsNew]); // eslint-disable-line react-hooks/exhaustive-deps
  function pickView(next) {
    setView(next);
    window.history.replaceState(null, '', next === 'all' ? window.location.pathname : `?view=${next}`);
  }

  useEffect(() => {
    try {
      const kept = window.localStorage.getItem('mc-jobs-layout');
      if (kept === 'board' || kept === 'map') setLayout(kept);
    } catch { /* private window */ }
  }, []);

  if (loading || !session) return null;

  function pick(next) {
    setLayout(next);
    try { window.localStorage.setItem('mc-jobs-layout', next); } catch { /* private window */ }
  }

  const builder = !!data?.settings?.feature_estimate_builder;
  const leads = leadRows(data?.opportunities);
  const counts = rows ? viewCounts(rows, leads.length) : {};
  const q = search.trim().toLowerCase();
  const shownLeads = ['all', 'leads'].includes(view)
    ? leads.filter(l => !q || [l.contact_name, l.company, l.project, l.address].some(v => String(v || '').toLowerCase().includes(q)))
    : [];
  const shown = rows ? sortRows(filterRows(rows, view, search)) : [];
  const total = shown.reduce((sum, r) => sum + r.value, 0);
  const label = row => (row.view === 'hold' ? 'On hold' : row.view === 'waiting' ? 'Estimate sent' : stageLabel(row.stage));
  const tone = row => (row.view === 'lost' ? 'red' : row.view === 'hold' ? 'amber' : ['approved', 'progress', 'completed'].includes(row.view) ? 'green' : '');
  const happened = row => (row.view === 'lost' ? row.job.loss_reason || '' : row.step?.sentence || '');
  const heading = VIEWS.find(v => v.key === view).label;
  // The row shows the open stages that have something in them. Finished, held,
  // lost and empty stages are under More.
  const showInRow = v => v.key === 'all' || v.key === view || (!['completed', 'hold', 'lost'].includes(v.key) && counts[v.key] > 0);
  const inRow = VIEWS.filter(showInRow);
  const inMore = VIEWS.filter(v => !showInRow(v));

  return (
    <AppShell>
      <div className="container">
        <div className="v2-head">
          <div>
            <div className="v2-kicker tan">Projects</div>
            <h1 className="v2-title">{view === 'all' ? 'All projects' : heading}</h1>
          </div>
          <div className="v2-chips">
            <button type="button" className={`v2-chip ${layout === 'list' ? 'active' : ''}`} aria-pressed={layout === 'list'} onClick={() => pick('list')}>List</button>
            <button type="button" className={`v2-chip ${layout === 'board' ? 'active' : ''}`} aria-pressed={layout === 'board'} onClick={() => pick('board')}>Board</button>
            <button type="button" className={`v2-chip ${layout === 'map' ? 'active' : ''}`} aria-pressed={layout === 'map'} onClick={() => pick('map')}>Map</button>
            {view === 'leads' && canManage && <button type="button" className="v2-btn" onClick={() => setRouteOpen(true)}>Sales route</button>}
            {['all', 'leads'].includes(view) && canManage && <button type="button" className={`v2-btn ${view === 'leads' ? 'v2-primary' : ''}`} onClick={desk.create}>New lead</button>}
            <button type="button" className={`v2-btn ${view === 'leads' ? '' : 'v2-primary'}`} onClick={() => router.push(appHref('newJob'))}>New job</button>
          </div>
        </div>

        <input className="v2-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, address or project number" aria-label="Search projects" />
        {layout !== 'board' && (
          <div className="v2-views" role="group" aria-label="Views">
            {inRow.map(v => (
              <button key={v.key} type="button" className={`v2-view ${view === v.key ? 'active' : ''}`} aria-pressed={view === v.key} onClick={() => pickView(v.key)}>
                {v.label} {rows && <small>{counts[v.key]}</small>}
              </button>
            ))}
            {inMore.length > 0 && (
              <select className="v2-view v2-view-more" aria-label="More stages" value="" onChange={e => pickView(e.target.value)}>
                <option value="" disabled>More</option>
                {inMore.map(v => <option key={v.key} value={v.key}>{v.label} ({counts[v.key] || 0})</option>)}
              </select>
            )}
          </div>
        )}

        {error && <div className="v2-error" role="alert"><span>{error}</span><button type="button" className="v2-btn" onClick={reload}>Try again</button></div>}
        {data?.missing?.length > 0 && <div className="v2-note">Some details are not available yet ({data.missing.map(m => m.name.replace(/_/g, ' ')).join(', ')}). A database update may still need to be run.</div>}
        {!rows && !error && [0, 1, 2, 3].map(i => <div key={i} className="v2-skeleton" />)}

        {view === 'leads' && layout !== 'board' && (
          <>
            <LeadsSection leads={data?.opportunities || []} search={search} desk={desk} canManage={canManage} loaded={!!rows} />
            {shown.length > 0 && <h2 className="v2-kicker ld-sub">Jobs still at the lead stage</h2>}
          </>
        )}

        {rows && (layout === 'list' || (view === 'leads' && layout === 'map')) && (
          <>
            {view !== 'leads' && shownLeads.length > 0 && (
              <div className="v2-table v2-leads">
                {shownLeads.map(l => (
                  <div key={l.id} className="v2-row">
                    <button type="button" className="v2-row-who ld-link" onClick={() => desk.open(l.id)}><b>{leadName(l)}</b><small>{l.address || l.site_address || l.contact_email || ''}</small></button>
                    <span className="v2-row-type">{l.project || ''}</span>
                    <span><span className="v2-pill green">Lead</span></span>
                    <span className="v2-row-money" />
                    <span className="v2-row-what">{l.source ? `From ${l.source}` : 'Not a job yet'}</span>
                    <span><button type="button" className="v2-btn" onClick={() => desk.open(l.id)}>Open lead</button></span>
                    <span className="v2-row-when">{ago(l.created_at, today)}</span>
                  </div>
                ))}
              </div>
            )}
            {shown.length > 0 && (
              <div className="v2-table">
                <div className="v2-row v2-row-head" aria-hidden="true">
                  <span>Client</span><span>Job type</span><span>Status</span><span className="v2-row-money">Value</span><span>What is happening</span><span>Next up</span><span>Updated</span>
                </div>
                {shown.map((row, i) => (
                  <div key={row.id} className="v2-row">
                    <Link href={jobHref(row.id)} className="v2-row-who">
                      <b>{row.job.customer_name || 'Unnamed customer'}</b>
                      <small>{[row.job.project_number, row.job.project_address || row.job.property_name].filter(Boolean).join(' · ') || 'No address yet'}</small>
                    </Link>
                    <span className="v2-row-type">{row.job.job_type || ''}</span>
                    <span><span className={`v2-pill ${tone(row)}`}>{label(row)}</span></span>
                    <span className="v2-row-money">{row.value ? fmtMoney(row.value) : ''}</span>
                    <span className="v2-row-what">{happened(row)}</span>
                    <span>{row.view !== 'lost' && <ActionLink job={row.job} step={row.step} builder={builder} primary={i === 0 && row.step?.needsYou} />}</span>
                    <span className="v2-row-when">{ago(row.updated, today)}</span>
                  </div>
                ))}
              </div>
            )}
            {view !== 'leads' && !shown.length && !shownLeads.length && <div className="v2-panel v2-empty">{search ? 'No job matches that search.' : 'No jobs in this view.'}</div>}
            {shown.length > 0 && (
              <div className="v2-foot">
                <span>{shown.length} {shown.length === 1 ? 'job' : 'jobs'}{total ? ` · ${fmtMoney(total)}` : ''}. Needs action first.</span>
                {view === 'completed' && <Link className="v2-link" href={appHref('completedJobs')}>Completed table and warranty dates</Link>}
              </div>
            )}
          </>
        )}

        {view === 'leads' && layout !== 'board' && canManage && <LeadFollowUps />}

        {rows && layout === 'map' && view !== 'leads' && (
          <JobsMap rows={view === 'all' ? shown.filter(r => !['lost', 'completed'].includes(r.view)) : shown} label={label} />
        )}

        {rows && layout === 'board' && (
          <div className="v2-board">
            {BOARD_VIEWS.map(key => {
              const list = sortRows(filterRows(rows, key, search));
              const extra = key === 'leads' ? leads.filter(l => !q || String(l.contact_name || '').toLowerCase().includes(q)) : [];
              return (
                <section key={key} className="v2-column" aria-label={VIEWS.find(v => v.key === key).label}>
                  <h2 className="v2-kicker">{VIEWS.find(v => v.key === key).label} {list.length + extra.length}</h2>
                  {extra.map(l => <button key={l.id} type="button" className="v2-card ld-link" onClick={() => desk.open(l.id)}><b>{leadName(l)}</b><small>{l.project || 'New lead'}</small></button>)}
                  {list.map(row => (
                    <Link key={row.id} href={jobHref(row.id)} className="v2-card">
                      <b>{row.job.customer_name || 'Unnamed customer'}</b>
                      <small>{row.job.job_type || row.job.project_address}</small>
                      {row.value > 0 && <small className="v2-mono">{fmtMoney(row.value)}</small>}
                      {row.step?.needsYou && <span className={`v2-pill ${row.step.tone}`}>{row.step.status}</span>}
                    </Link>
                  ))}
                  {!list.length && !extra.length && <div className="v2-muted">None</div>}
                </section>
              );
            })}
          </div>
        )}
      </div>
      {desk.popups}
      <ManualRouteBuilderModal open={routeOpen} onClose={() => setRouteOpen(false)} />
    </AppShell>
  );
}
