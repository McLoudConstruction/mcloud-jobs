'use client';
// Projects in a list, board or map, with a view for each part of the work and
// the next step on each row. Leads have their own page.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRequireAuth } from '../../lib/useAuth';
import AppShell from '../AppShell';
import JobsMap from './JobsMap';
import { useBoard } from '../../lib/useBoard';
import { VIEWS, filterRows, sortRows, viewCounts, isLeadRow } from '../../lib/jobBoard';
import JobRows, { rowLabel } from './JobRows';
import { appHref, jobHref } from '../../lib/links';
import { fmtMoney } from '../../lib/format';

const BOARD_VIEWS = ['estimating', 'waiting', 'approved', 'progress', 'closing'];

export default function JobsBoard() {
  const { session, loading } = useRequireAuth();
  const router = useRouter();
  const { data, rows, error, reload, today } = useBoard(session);
  const [view, setView] = useState('all');
  const [layout, setLayout] = useState('list');
  const [search, setSearch] = useState('');

  const params = useSearchParams();
  const wantedView = params.get('view');

  useEffect(() => { if (VIEWS.some(v => v.key === wantedView)) setView(wantedView); }, [wantedView]);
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
  const counts = rows ? viewCounts(rows) : {};
  const shown = rows ? sortRows(filterRows(rows, view, search)) : [];
  const total = shown.reduce((sum, r) => sum + r.value, 0);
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
            <button type="button" className="v2-btn v2-primary" onClick={() => router.push(appHref('newJob'))}>New job</button>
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

        {rows && layout === 'list' && (
          <>
            {shown.length > 0 && <JobRows rows={shown} builder={builder} today={today} />}
            {!shown.length && <div className="v2-panel v2-empty">{search ? 'No project matches that search.' : 'No projects in this view.'}</div>}
            {shown.length > 0 && (
              <div className="v2-foot">
                <span>{shown.length} {shown.length === 1 ? 'job' : 'jobs'}{total ? ` · ${fmtMoney(total)}` : ''}. Needs action first.</span>
                {view === 'completed' && <Link className="v2-link" href={appHref('completedJobs')}>Completed table and warranty dates</Link>}
              </div>
            )}
          </>
        )}

        {rows && layout === 'map' && (
          <JobsMap rows={view === 'all' ? shown.filter(r => !isLeadRow(r) && !['lost', 'completed'].includes(r.view)) : shown} label={rowLabel} />
        )}

        {rows && layout === 'board' && (
          <div className="v2-board">
            {BOARD_VIEWS.map(key => {
              const list = sortRows(filterRows(rows, key, search));
              return (
                <section key={key} className="v2-column" aria-label={VIEWS.find(v => v.key === key).label}>
                  <h2 className="v2-kicker">{VIEWS.find(v => v.key === key).label} {list.length}</h2>
                  {list.map(row => (
                    <Link key={row.id} href={jobHref(row.id)} className="v2-card">
                      <b>{row.job.customer_name || 'Unnamed customer'}</b>
                      <small>{row.job.job_type || row.job.project_address}</small>
                      {row.value > 0 && <small className="v2-mono">{fmtMoney(row.value)}</small>}
                      {row.step?.needsYou && <span className={`v2-pill ${row.step.tone}`}>{row.step.status}</span>}
                    </Link>
                  ))}
                  {!list.length && <div className="v2-muted">None</div>}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
