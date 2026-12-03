'use client';
// Portal v3 plan: where the work is, in plain words, plus blackout days.
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { supabase } from '../../../../lib/supabaseClient';
import { usePortalAuth } from '../../../../lib/usePortalAuth';
import usePortalV3 from '../../../../lib/usePortalV3';
import { planRows, buildIcs } from '../../../../lib/portalPlan';
import PortalShell from '../../../../components/portal/PortalShell';
import CustomerBlackoutCard from '../../../../components/CustomerBlackoutCard';
import LoadingScreen from '../../../../components/LoadingScreen';

export default function PlanPage() {
  const { jobKey } = useParams();
  const router = useRouter();
  const { session, loading } = usePortalAuth();
  const { flag, jobs, loaded } = usePortalV3(session);
  const job = useMemo(() => jobs.find(j => j.slug === jobKey), [jobs, jobKey]);
  const [phases, setPhases] = useState(null);

  useEffect(() => { if (loaded && flag === false) router.replace('/customerportal/schedule'); }, [loaded, flag, router]);
  useEffect(() => { if (loaded && flag && !job && jobs[0]) router.replace(`/customerportal/${jobs[0].slug}/plan`); }, [loaded, flag, job, jobs, router]);
  useEffect(() => {
    if (!job?.job_id) return;
    supabase.from('job_phases').select('id, label, start_date, end_date, sort_order').eq('job_id', job.job_id).eq('status', 'published').order('sort_order').then(({ data }) => setPhases(data || []));
  }, [job?.job_id]);

  if (loading || !session) return <LoadingScreen />;
  if (!loaded || flag === null || (job && !phases)) return <PortalShell jobs={jobs} job={job}><p className="pt-center" role="status">Opening your plan…</p></PortalShell>;
  if (flag === false || !job) return null;

  const today = new Date().toISOString().slice(0, 10);
  const rows = planRows(phases, today);
  function download() {
    const blob = new Blob([buildIcs(phases, job.project_name)], { type: 'text/calendar' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'project-plan.ics'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  return (
    <PortalShell jobs={jobs} job={job} active="now">
      <p className="pt-kicker"><a className="cx-link" href={`/customerportal/${job.slug}`}>Back to now</a></p>
      <h1 className="pt-headline">The plan</h1>
      {rows.length === 0 ? <p className="pt-quiet">Your plan is not posted yet. We will email you the day it is.</p> : (
        <ol className="pt-plan">
          {rows.map(r => (
            <li key={r.id} className={`pt-plan-row ${r.state}`}>
              <span className="pt-plan-dot" aria-hidden="true" />
              <span className="pt-plan-label">{r.label}</span>
              <span className="pt-plan-when">{r.when}<span className="pt-plan-range"> · {r.range}</span></span>
            </li>
          ))}
        </ol>
      )}
      {rows.length > 0 && <p><button type="button" className="pt-go" onClick={download}>Add to my calendar</button></p>}
      <p className="pt-quiet">Dates can move with weather, inspections, and deliveries. We will tell you here and by email when they do.</p>
      <CustomerBlackoutCard key={job.job_id} job={{ id: job.job_id, contract_finalized_at: job.contract_signed ? 'signed' : null }} />
    </PortalShell>
  );
}
