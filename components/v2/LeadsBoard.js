'use client';
// Every lead in one place: people who are not a job yet, jobs still at the lead
// stage, and who to follow up with.
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRequireAuth } from '../../lib/useAuth';
import { useStaffAuth } from '../../lib/staffAuthContext';
import { canAccessPath } from '../../lib/permissions';
import { useBoard } from '../../lib/useBoard';
import { filterRows, sortRows } from '../../lib/jobBoard';
import { appHref } from '../../lib/links';
import AppShell from '../AppShell';
import { useLeadDesk } from '../leads/useLeadDesk';
import LeadsSection, { LeadFollowUps } from '../leads/LeadsSection';
import ManualRouteBuilderModal from '../ManualRouteBuilderModal';
import JobRows from './JobRows';

export default function LeadsBoard() {
  const { session, loading } = useRequireAuth();
  const router = useRouter();
  const { data, rows, error, reload, today } = useBoard(session);
  const [search, setSearch] = useState('');
  const [routeOpen, setRouteOpen] = useState(false);
  const params = useSearchParams();
  const wantedLead = params.get('lead');
  const wantsNew = params.get('new') === '1';
  const { role } = useStaffAuth() || {};
  const canManage = canAccessPath(role, '/sales');
  const desk = useLeadDesk(data?.opportunities || [], reload);

  // A link to one lead, or to a new one, is used once and then cleared so the
  // same link works again.
  useEffect(() => {
    if (!wantedLead && !wantsNew) return;
    if (wantedLead) desk.open(wantedLead); else desk.create();
    window.history.replaceState(null, '', window.location.pathname);
  }, [wantedLead, wantsNew]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading || !session) return null;

  const jobs = rows ? sortRows(filterRows(rows, 'leads', search)) : [];

  return (
    <AppShell>
      <div className="container">
        <div className="v2-head">
          <div>
            <div className="v2-kicker tan">Projects</div>
            <h1 className="v2-title">Leads</h1>
          </div>
          <div className="v2-chips">
            {canManage && <button type="button" className="v2-btn" onClick={() => setRouteOpen(true)}>Sales route</button>}
            <button type="button" className="v2-btn" onClick={() => router.push(appHref('newJob'))}>New job</button>
            {canManage && <button type="button" className="v2-btn v2-primary" onClick={desk.create}>New lead</button>}
          </div>
        </div>

        <input className="v2-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, address or project" aria-label="Search leads" />

        {error && <div className="v2-error" role="alert"><span>{error}</span><button type="button" className="v2-btn" onClick={reload}>Try again</button></div>}
        {data?.missing?.length > 0 && <div className="v2-note">Some details are not available yet ({data.missing.map(m => m.name.replace(/_/g, ' ')).join(', ')}). A database update may still need to be run.</div>}

        <LeadsSection leads={data?.opportunities || []} search={search} desk={desk} canManage={canManage} loaded={!!rows} />

        {jobs.length > 0 && (
          <>
            <h2 className="v2-kicker ld-sub">Jobs still at the lead stage ({jobs.length})</h2>
            <JobRows rows={jobs} builder={!!data?.settings?.feature_estimate_builder} today={today} />
          </>
        )}

        {canManage && <LeadFollowUps />}
      </div>
      {desk.popups}
      <ManualRouteBuilderModal open={routeOpen} onClose={() => setRouteOpen(false)} />
    </AppShell>
  );
}
