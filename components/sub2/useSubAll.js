'use client';
// Everything the redesigned sub portal reads, for one signed in login.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { loadMemberships, pickMembership, loadWorkOrders, loadJobs, shapeJob, COMPANY_KEY } from '../../lib/sub/data';

const EMPTY = { memberships: [], company: null, role: null, me: null, workOrders: [], jobs: {}, rfps: [], waivers: [], punch: [], punchLists: [], summary: null, unread: 0, updates: [], phases: [], events: [], requests: [], away: [] };

// A list that fails to load must not look like an empty one.
async function rows(query, failures) {
  const { data, error } = await query;
  if (error) { failures.push(error.message); return []; }
  return data || [];
}

async function fetchAll(session) {
  const email = session.user.email;
  const memberships = await loadMemberships(supabase, email);
  let wanted = null;
  try { wanted = window.localStorage.getItem(COMPANY_KEY); } catch { /* private browsing */ }
  const mine = pickMembership(memberships, wanted);
  if (!mine) return { ...EMPTY, memberships };
  const id = mine.company_id;
  const role = mine.role === 'admin' ? 'admin' : 'crew';
  const admin = role === 'admin';
  const failures = [];
  const none = Promise.resolve([]);

  const [workOrders, jobs, rfps, waivers, punch, unreadRes, updates, phases, events, requests, away, summaryRes] = await Promise.all([
    loadWorkOrders(supabase, id, role).catch(e => { failures.push(e.message); return []; }),
    loadJobs(supabase).catch(e => { failures.push(e.message); return {}; }),
    admin ? rows(supabase.from('sub_visible_rfps').select('*').eq('company_id', id), failures) : none,
    admin ? rows(supabase.from('lien_waivers').select('*').eq('company_id', id).eq('direction', 'from_sub').order('created_at', { ascending: false }), failures) : none,
    rows(supabase.from('punch_items').select('*').eq('assigned_company_id', id).order('created_at', { ascending: false }), failures),
    supabase.from('sub_messages').select('*', { count: 'exact', head: true }).eq('company_id', id).eq('sender', 'staff').is('read_at', null),
    rows(supabase.from('portal_notifications').select('*').eq('recipient_kind', 'subcontractor').eq('company_id', id).eq('dismissed', false).order('created_at', { ascending: false }).limit(100), failures),
    rows(supabase.from('sub_visible_phases').select('*'), failures),
    rows(supabase.from('schedule_events').select('*'), failures),
    rows(supabase.from('schedule_requests').select('*').eq('company_id', id).order('requested_date', { ascending: false }), failures),
    rows(supabase.from('company_unavailability').select('*').eq('company_id', id).order('start_date'), failures),
    admin ? supabase.rpc('sub_compliance_summary', { target_company_id: id }) : Promise.resolve({ data: null }),
  ]);

  const punchJobs = [...new Set(punch.filter(p => p.kind === 'punch').map(p => p.job_id))];
  const punchLists = punchJobs.length
    ? await rows(supabase.from('punch_lists').select('job_id, sent_to_subs_at, schedule_by, due_date').in('job_id', punchJobs).not('sent_to_subs_at', 'is', null), failures)
    : [];

  // Jobs known only through a bid request still need a name.
  const allJobs = { ...jobs };
  for (const r of rfps) {
    if (r.job_id && !allJobs[r.job_id]) allJobs[r.job_id] = shapeJob({ id: r.job_id, project_number: r.project_number, job_number: r.job_number, customer_name: r.customer_name, stage: r.stage, project_address: r.project_address, bidOnly: true });
  }

  return {
    memberships, company: mine.companies, role, me: mine, workOrders, jobs: allJobs, rfps, waivers, punch, punchLists,
    summary: summaryRes?.error ? null : summaryRes?.data || null,
    unread: unreadRes?.count || 0, updates, phases, events, requests, away,
    failed: failures.length > 0,
  };
}

export default function useSubAll() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [data, setData] = useState(EMPTY);
  const [state, setState] = useState('loading'); // loading | ready | unlinked | error
  const ticket = useRef(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: s }) => {
      if (!s.session) { router.replace('/sub-portal/login'); return; }
      setSession(s.session);
    });
  }, [router]);

  const reload = useCallback(async () => {
    if (!session) return;
    const mine = ++ticket.current;
    try {
      const next = await fetchAll(session);
      if (mine !== ticket.current) return;
      setData(next);
      setState(next.company ? 'ready' : 'unlinked');
    } catch (err) {
      console.error('Sub portal load failed:', err.message);
      if (mine === ticket.current) setState(s => (s === 'ready' ? s : 'error'));
    }
  }, [session]);

  useEffect(() => { reload(); }, [reload]);

  const companyId = data.company?.id;
  useEffect(() => {
    if (!companyId) return undefined;
    supabase.rpc('mark_sub_portal_viewed', { target_company_id: companyId }).then(() => {}, () => {});
    let timer = null;
    const soon = () => { clearTimeout(timer); timer = setTimeout(reload, 400); };
    let channel = supabase.channel(`sub2-${companyId}`);
    for (const [table, column] of [['work_orders', 'company_id'], ['rfp_recipients', 'company_id'], ['lien_waivers', 'company_id'], ['punch_items', 'assigned_company_id'], ['sub_messages', 'company_id'], ['portal_notifications', 'company_id'], ['schedule_requests', 'company_id'], ['sub_compliance_docs', 'company_id'], ['company_unavailability', 'company_id']]) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `${column}=eq.${companyId}` }, soon);
    }
    channel.subscribe();
    // Crew logins read work orders through a view that sends no live updates.
    const back = () => { if (document.visibilityState === 'visible') soon(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', back); supabase.removeChannel(channel); };
  }, [companyId, reload]);

  return { session, ...data, state, reload };
}
