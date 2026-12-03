'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { useRequireAuth } from '../../lib/useAuth';
import AppShell from '../../components/AppShell';
import MobileFab from '../../components/MobileFab';
import { STAGE_ORDER, STAGE_LABELS, formattedProjectNumber } from '../../lib/constants';

// Work is finished once a job reaches Completed — through invoicing and
// payment it stays on the Completed tab rather than crowding Active.
import JobsBoard from '../../components/v2/JobsBoard';
import { useLayout } from '../../lib/useLayout';
import { useJobHoldOn } from '../../lib/useJobHold';
import { appHref } from '../../lib/links';
import { isLeadStageJob } from '../../lib/leads';
import LoadingScreen from '../../components/LoadingScreen';
const COMPLETED_STAGES = ['completed', 'invoiced', 'paid'];
const ACTIVE_STAGE_ORDER = STAGE_ORDER.filter(s => !COMPLETED_STAGES.includes(s));
const STAGES = ['all', ...ACTIVE_STAGE_ORDER];
const TAB_LABELS = { all: 'All', ...STAGE_LABELS };

function fmtDate(v) {
  if (!v) return '—';
  return new Date(v).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function ClassicJobTracker() {
  const { session, loading } = useRequireAuth();
  const router = useRouter();
  const [jobs, setJobs] = useState([]);
  const [view, setView] = useState('active'); // 'active' | 'completed' | 'lost'
  const [stage, setStage] = useState('all');
  const [search, setSearch] = useState('');
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    function checkSize() { setIsMobile(window.innerWidth < 900); }
    checkSize();
    window.addEventListener('resize', checkSize);
    return () => window.removeEventListener('resize', checkSize);
  }, []);

  useEffect(() => {
    if (!session) return;

    let mounted = true;
    const load = () =>
      supabase.from('jobs').select('*').order('created_at', { ascending: false }).then(({ data }) => {
        if (mounted && data) setJobs(data);
      });
    load();

    const channel = supabase
      .channel('jobs-tracker')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, load)
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, [session]);

  const activeJobs = useMemo(() => jobs.filter(j => j.stage !== 'lost' && !COMPLETED_STAGES.includes(j.stage) && !isLeadStageJob(j)), [jobs]);
  const holdOn = useJobHoldOn(!!session);
  const [holds, setHolds] = useState({});
  useEffect(() => {
    if (!holdOn) return;
    supabase.from('job_holds').select('job_id, reason, follow_up_on')
      .then(({ data }) => setHolds(Object.fromEntries((data || []).map(h => [h.job_id, h]))));
  }, [holdOn]);
  const holdBadge = job => holds[job.id] && holdOn
    ? <span className="badge badge-declined" style={{ flexShrink: 0 }} title={holds[job.id].reason}>On hold</span>
    : null;
  const completedJobs = useMemo(() => jobs.filter(j => COMPLETED_STAGES.includes(j.stage)), [jobs]);
  const lostJobs = useMemo(() => jobs.filter(j => j.stage === 'lost'), [jobs]);

  const filtered = useMemo(() => {
    const base = view === 'lost' ? lostJobs : view === 'completed' ? completedJobs : activeJobs;
    return base.filter(j => {
      if (view === 'active' && stage !== 'all' && j.stage !== stage) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (j.project_number || '').toLowerCase().includes(q) ||
        (j.project_number || '').toLowerCase().includes(q) ||
        (j.customer_name || '').toLowerCase().includes(q) ||
        (j.project_address || '').toLowerCase().includes(q) ||
        (j.property_name || '').toLowerCase().includes(q) ||
        (j.loss_reason || '').toLowerCase().includes(q)
      );
    });
  }, [activeJobs, completedJobs, lostJobs, view, stage, search]);

  if (loading || !session) return <LoadingScreen />;

  return (
    <AppShell>
      <div className="container">
        <div className="top-actions">
          <h2 style={{ margin: 0, color: 'var(--heading)' }}>Projects</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href={appHref('leads')} className="btn">Leads</Link>
            {!isMobile && <Link href="/jobs/new" className="btn btn-primary">+ New Opportunity</Link>}
          </div>
        </div>

        {isMobile && (
          <MobileFab
            label="New Opportunity"
            items={[{ label: '+ New Opportunity', primary: true, onClick: () => router.push('/jobs/new') }]}
          />
        )}

        <div className="stage-tabs" style={{ marginBottom: 14 }}>
          <button className={`stage-tab ${view === 'active' ? 'active' : ''}`} onClick={() => setView('active')}>
            Active ({activeJobs.length})
          </button>
          <button className={`stage-tab ${view === 'completed' ? 'active' : ''}`} onClick={() => setView('completed')}>
            Completed ({completedJobs.length})
          </button>
          <button className={`stage-tab ${view === 'lost' ? 'active' : ''}`} onClick={() => setView('lost')}>
            Closed Lost ({lostJobs.length})
          </button>
        </div>

        {holdOn && view === 'completed' && (
          <div style={{ marginBottom: 12 }}>
            <Link href={appHref('completedJobs')} className="btn btn-sm">Completed table and warranty dates</Link>
          </div>
        )}

        {isMobile ? (
          <div className="list-toolbar">
            <div className="search-bar">
              <input
                placeholder={view === 'lost' ? 'Search…' : 'Search…'}
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            {view === 'active' && (
              <select value={stage} onChange={e => setStage(e.target.value)} aria-label="Phase">
                {STAGES.map(s => (
                  <option key={s} value={s}>
                    {TAB_LABELS[s]} ({s !== 'all' ? activeJobs.filter(j => j.stage === s).length : activeJobs.length})
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : (
          <>
            <div className="search-bar">
              <input
                placeholder={view === 'lost' ? 'Search by project #, customer, address, or loss reason…' : 'Search by project #, customer, or address…'}
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>

            {view === 'active' && (
              <select value={stage} onChange={e => setStage(e.target.value)} style={{ marginBottom: 18 }}>
                {STAGES.map(s => (
                  <option key={s} value={s}>
                    {TAB_LABELS[s]} ({s !== 'all' ? activeJobs.filter(j => j.stage === s).length : activeJobs.length})
                  </option>
                ))}
              </select>
            )}
          </>
        )}

        {filtered.length === 0 && <div className="empty-state">{view === 'lost' ? 'Nothing here yet.' : view === 'completed' ? 'No completed projects yet.' : 'No jobs here yet.'}</div>}

        {isMobile ? (
          <div className="entity-mobile-list">
            {filtered.map(job => (
              <Link key={job.id} href={`/jobs/${job.id}`} className="entity-mobile-row">
                <span className="entity-mobile-row-text">
                  <span className="entity-mobile-row-title">{job.customer_name || 'Unnamed customer'}</span>
                  <span className="entity-mobile-row-sub">
                    {formattedProjectNumber(job)}{job.property_name ? ` · ${job.property_name}` : ''}{job.project_address ? ` · ${job.project_address}` : ''}
                  </span>
                </span>
                {holdBadge(job)}
                <span className={`badge badge-${job.stage}`} style={{ flexShrink: 0 }}>{STAGE_LABELS[job.stage]}</span>
                <span className="jobs-row-chevron" aria-hidden="true">›</span>
              </Link>
            ))}
          </div>
        ) : (
          filtered.map(job => (
            <Link key={job.id} href={`/jobs/${job.id}`} className="job-row">
              <div className="job-main">
                <span className="job-number">{formattedProjectNumber(job)}</span>
                <span className="job-customer">{job.customer_name || 'Unnamed customer'}</span>
                {job.property_name && <span className="job-address" style={{ fontWeight: 600 }}>{job.property_name}</span>}
                <span className="job-address">{job.project_address || 'No address yet'}</span>
                {view === 'lost' && job.loss_reason && (
                  <span className="job-address" style={{ color: 'var(--ink-soft)' }}>Loss reason: {job.loss_reason}</span>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                {view === 'active' && job.job_type && <span style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{job.job_type}</span>}
                {view === 'active' && job.over_budget_notified && <span className="badge badge-declined" style={{ fontSize: 10 }}>Over Budget</span>}
                {holdBadge(job)}
                <span className={`badge badge-${job.stage}`}>{STAGE_LABELS[job.stage]}</span>
                {view === 'lost' && <span style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>{fmtDate(job.lost_at)}</span>}
              </div>
            </Link>
          ))
        )}
      </div>
    </AppShell>
  );
}


function Tracker() {
  const { on } = useLayout();
  const params = useSearchParams();
  const router = useRouter();
  const view = params.get('view');
  const oldLeadLink = ['leads', 'walkthroughs'].includes(view);
  // Bookmarks and emails from when leads were a view on Projects.
  useEffect(() => {
    if (!oldLeadLink) return;
    const keep = new URLSearchParams(params);
    keep.delete('view');
    router.replace(`${appHref('leads')}${keep.size ? `?${keep}` : ''}`);
  }, [oldLeadLink, params, router]);
  if (oldLeadLink) return null;
  return on ? <JobsBoard /> : <ClassicJobTracker />;
}

export default function JobTrackerPage() {
  return <Suspense fallback={null}><Tracker /></Suspense>;
}
