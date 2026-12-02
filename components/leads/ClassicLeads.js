'use client';
// Leads for the classic layout.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { useRequireAuth } from '../../lib/useAuth';
import { useStaffAuth } from '../../lib/staffAuthContext';
import { canAccessPath } from '../../lib/permissions';
import AppShell from '../AppShell';
import { useLeadDesk } from './useLeadDesk';
import { isLeadStageJob } from '../../lib/leads';
import { jobHref } from '../../lib/links';
import { formattedProjectNumber } from '../../lib/constants';
import LeadsSection, { LeadFollowUps } from './LeadsSection';

export default function ClassicLeads() {
  const { session, loading } = useRequireAuth();
  const { role } = useStaffAuth() || {};
  const params = useSearchParams();
  const [leads, setLeads] = useState(null);
  const [search, setSearch] = useState('');
  const [jobs, setJobs] = useState([]);
  const load = useCallback(async () => {
    const [opps, early] = await Promise.all([
      supabase.from('opportunities').select('*').order('date_taken', { ascending: false }),
      supabase.from('jobs').select('*').eq('stage', 'new').order('created_at', { ascending: false }),
    ]);
    setLeads(opps.data || []);
    setJobs((early.data || []).filter(isLeadStageJob));
  }, []);
  useEffect(() => { if (session) load(); }, [session, load]);
  const desk = useLeadDesk(leads || [], load, { openId: params.get('lead'), create: params.get('new') === '1' });
  const canManage = canAccessPath(role, '/sales');

  const q = search.trim().toLowerCase();
  const shownJobs = jobs.filter(j => !q || [j.project_number, j.customer_name, j.project_address, j.property_name].some(v => String(v || '').toLowerCase().includes(q)));

  if (loading || !session) return null;
  return (
    <AppShell>
      <div className="container">
        <div className="top-actions">
          <h2 style={{ margin: 0, color: 'var(--heading)' }}>Leads</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href="/jobs" className="btn">Projects</Link>
            {canManage && <button type="button" className="btn btn-primary" onClick={desk.create}>+ New Lead</button>}
          </div>
        </div>
        <div className="search-bar"><input placeholder="Search leads" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <LeadsSection leads={leads || []} search={search} desk={desk} canManage={canManage} loaded={!!leads} />
        {shownJobs.length > 0 && (
          <>
            <h3 style={{ color: 'var(--heading)' }}>Jobs still at the lead stage ({shownJobs.length})</h3>
            {shownJobs.map(job => (
              <Link key={job.id} href={jobHref(job.id)} className="job-row">
                <div className="job-main">
                  <span className="job-number">{formattedProjectNumber(job)}</span>
                  <span className="job-customer">{job.customer_name || 'Unnamed customer'}</span>
                  <span className="job-address">{job.project_address || 'No address yet'}</span>
                </div>
              </Link>
            ))}
          </>
        )}
        {canManage && <LeadFollowUps />}
      </div>
      {desk.popups}
    </AppShell>
  );
}
