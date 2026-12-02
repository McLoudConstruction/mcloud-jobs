'use client';
import { useState, useEffect, useCallback } from 'react';
import { supabase } from './supabaseClient';
import { loadMemberships, pickMembership, loadWorkOrders, loadJobs, COMPANY_KEY } from './sub/data';

// Shared by the sub portal pages: company, role, work orders and visible jobs,
// all keyed off the same session. Role always comes from the team list.
export function useSubPortalData(session) {
  const [company, setCompany] = useState(null);
  const [role, setRole] = useState(null); // 'admin' | 'crew'
  const [workOrders, setWorkOrders] = useState([]);
  const [jobsById, setJobsById] = useState({});
  const [ready, setReady] = useState(false);

  const loadAll = useCallback(async (email) => {
    try {
      let wanted = null;
      try { wanted = window.localStorage.getItem(COMPANY_KEY); } catch { /* private browsing */ }
      const mine = pickMembership(await loadMemberships(supabase, email), wanted);
      if (!mine) { setReady(true); return; }
      setCompany(mine.companies);
      setRole(mine.role);
      const [orders, jobs] = await Promise.all([loadWorkOrders(supabase, mine.company_id, mine.role), loadJobs(supabase)]);
      setWorkOrders(orders);
      setJobsById(jobs);
      supabase.rpc('mark_sub_portal_viewed', { target_company_id: mine.company_id }).then(() => {});
    } catch (err) {
      console.error('Sub portal load failed:', err.message);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!session) return;
    const email = session.user.email;
    loadAll(email);
    // Crew logins read through a view, which sends no live updates, so also
    // look again whenever the window comes back to the front.
    const again = () => { if (document.visibilityState === 'visible') loadAll(email); };
    document.addEventListener('visibilitychange', again);
    const channel = supabase.channel('sub-portal-data').on('postgres_changes', { event: '*', schema: 'public', table: 'work_orders' }, () => loadAll(email)).subscribe();
    return () => { document.removeEventListener('visibilitychange', again); supabase.removeChannel(channel); };
  }, [session, loadAll]);

  return { company, role, workOrders, jobsById, ready };
}
