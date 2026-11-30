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
import LeadsSection, { LeadFollowUps } from './LeadsSection';

export default function ClassicLeads() {
  const { session, loading } = useRequireAuth();
  const { role } = useStaffAuth() || {};
  const params = useSearchParams();
  const [leads, setLeads] = useState(null);
  const [search, setSearch] = useState('');
  const load = useCallback(async () => {
    const { data } = await supabase.from('opportunities').select('*').order('date_taken', { ascending: false });
    setLeads(data || []);
  }, []);
  useEffect(() => { if (session) load(); }, [session, load]);
  const desk = useLeadDesk(leads || [], load, { openId: params.get('lead'), create: params.get('new') === '1' });
  const canManage = canAccessPath(role, '/sales');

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
        {canManage && <LeadFollowUps />}
      </div>
      {desk.popups}
    </AppShell>
  );
}
