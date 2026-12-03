'use client';
import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '../../../../lib/supabaseClient';
import { WORK_ORDER_STATUS_LABELS, STAGE_LABELS, subPortalJobHeading } from '../../../../lib/constants';
import SubPortalShell from '../../../../components/SubPortalShell';
import { loadMemberships, loadWorkOrders, shapeJob } from '../../../../lib/sub/data';
import { fmtMoney } from '../../../../lib/format';
import ProjectNext from '../../../../components/sub2/Project';
import SubVersion from '../../../../components/sub2/SubVersion';
import LoadingScreen from '../../../../components/LoadingScreen';

function fmtDate(v) {
  if (!v) return '—';
  return new Date(v.length === 10 ? v + 'T00:00:00' : v).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

function SubPortalProjectPage() {
  const router = useRouter();
  const { jobId } = useParams();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState(null);
  const [company, setCompany] = useState(null);
  const [job, setJob] = useState(null);
  const [workOrders, setWorkOrders] = useState([]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) { router.replace('/sub-portal/login'); return; }
      setSession(data.session);
      setLoading(false);
    });
  }, [router]);

  const load = useCallback(async (email) => {
    const { data: jobData } = await supabase.from('sub_visible_jobs').select('*').eq('id', jobId).maybeSingle();
    if (jobData) setJob(shapeJob(jobData));

    const memberships = await loadMemberships(supabase, email);
    // The company with work on this job, when the login belongs to several.
    for (const m of memberships) {
      const orders = await loadWorkOrders(supabase, m.company_id, m.role, jobId);
      if (orders.length || m === memberships[memberships.length - 1]) {
        setCompany(m.companies);
        setRole(m.role);
        setWorkOrders(orders);
        break;
      }
    }
  }, [jobId]);

  useEffect(() => {
    if (!session) return;
    load(session.user.email);
    const channel = supabase.channel(`sub-project-${jobId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'work_orders', filter: `job_id=eq.${jobId}` }, () => load(session.user.email)).subscribe();
    return () => supabase.removeChannel(channel);
  }, [session, jobId, load]);

  if (loading || !session || !job) return <LoadingScreen />;

  return (
    <SubPortalShell company={company} role={role}>
      <div className="container container-wide" style={{ paddingTop: 24 }}>
        <Link href="/sub-portal/dashboard" className="btn btn-sm">← Back</Link>

        <div className="dash-section" style={{ paddingTop: 20 }}>
          <h3>{subPortalJobHeading(job)}</h3>
          {(job.customer_name || job.project_address) && (
            <div style={{ fontSize: 12.5, color: 'var(--ink-soft)', marginTop: -8, marginBottom: 18 }}>
              {[job.customer_name, job.project_address].filter(Boolean).join(' · ')}
            </div>
          )}
          <div className="portal-info-grid">
            <div>
              <div className="portal-info-label">Job Type</div>
              <div className="portal-info-value">{job.job_type || '—'}</div>
            </div>
            <div>
              <div className="portal-info-label">Stage</div>
              <div className="portal-info-value">{job.stage ? (STAGE_LABELS[job.stage] || job.stage) : '—'}</div>
            </div>
            <div>
              <div className="portal-info-label">Scheduled Start</div>
              <div className="portal-info-value">{fmtDate(job.scheduled_start_date)}</div>
            </div>
            <div>
              <div className="portal-info-label">Est. Completion</div>
              <div className="portal-info-value">{fmtDate(job.expected_close_date)}</div>
            </div>
          </div>
        </div>

        <div className="dash-section">
          <h3>Work Orders on This Job</h3>
          {workOrders.length === 0 && <div className="empty-state">Nothing here yet.</div>}
          {workOrders.map(wo => (
            <Link key={wo.id} href={`/sub-portal/work-orders/${wo.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid var(--line)' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{wo.description}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {role === 'admin' && <span style={{ fontSize: 13, fontWeight: 600 }}>{fmtMoney(wo.amount)}</span>}
                  <span className={`badge badge-${wo.status}`}>{WORK_ORDER_STATUS_LABELS[wo.status]}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </SubPortalShell>
  );
}

// The earlier screen, or the redesigned one when it is switched on.
export default function Page() {
  return <SubVersion Old={SubPortalProjectPage} Next={ProjectNext} />;
}
