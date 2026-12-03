'use client';
// Portal v3 "Now": how it's going, the one thing that needs you, and when we
// are next there. Opened by a customer safe slug, never the job number.
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { supabase } from '../../../lib/supabaseClient';
import { usePortalAuth } from '../../../lib/usePortalAuth';
import usePortalV3 from '../../../lib/usePortalV3';
import { localISODate, pickNextVisit } from '../../../lib/nextVisit';
import { customerStage } from '../../../lib/portalStatus';
import { dayCount, nowHeadline } from '../../../lib/portalNow';
import { pickNeed } from '../../../lib/portalNeeds';
import { timeAgo } from '../../../lib/portalRelative';
import { EMPTY, OFFICE_PHONE, OFFICE_TEL } from '../../../lib/portalCopy';
import { formatMoney } from '../../../lib/billing';
import PasskeyOffer from '../../../components/portal/PasskeyOffer';
import PortalShell from '../../../components/portal/PortalShell';
import { PhaseRibbon, NeedsYou, Countdown } from '../../../components/portal/NowParts';
import LoadingScreen from '../../../components/LoadingScreen';

const clock = t => {
  if (!t) return null;
  const [h, m] = String(t).split(':');
  const d = new Date(); d.setHours(Number(h), Number(m || 0), 0, 0);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
};

export default function NowPage() {
  const { jobKey } = useParams();
  const router = useRouter();
  const { session, loading } = usePortalAuth();
  const { flag, jobs, loaded } = usePortalV3(session);
  const job = useMemo(() => jobs.find(j => j.slug === jobKey), [jobs, jobKey]);
  const [data, setData] = useState(null);
  const today = localISODate();

  // Not switched on: stay on the earlier portal.
  useEffect(() => { if (loaded && flag === false) router.replace('/customerportal/projects'); }, [loaded, flag, router]);
  // An unknown or old slug goes to the customer's own first project.
  useEffect(() => { if (loaded && flag && !job && jobs[0]) router.replace(`/customerportal/${jobs[0].slug}`); }, [loaded, flag, job, jobs, router]);

  useEffect(() => {
    if (!job?.job_id) return undefined;
    let live = true;
    const id = job.job_id;
    supabase.rpc('mark_portal_viewed', { target_job_id: id }).then(() => {}, () => {});
    Promise.all([
      supabase.from('job_phases').select('id, label, start_date, end_date, duration_days, sort_order, allow_weekend_work').eq('job_id', id).eq('status', 'published').order('sort_order'),
      supabase.rpc('customer_job_events', { target_job_id: id }),
      supabase.from('job_updates').select('headline, work_completed, created_at, sent_at').eq('job_id', id).eq('is_internal', false).not('sent_at', 'is', null).order('created_at', { ascending: false }).limit(1),
      supabase.from('change_orders').select('id, amount, description, sent_at, declined_at, approved_at, co_signatures, is_mandatory').eq('job_id', id),
      supabase.from('invoices').select('id, amount, status').eq('job_id', id).eq('status', 'sent'),
      supabase.from('job_questions').select('id, sender, message, customer_read_at').eq('job_id', id).eq('sender', 'admin').is('customer_read_at', null),
      supabase.from('punch_items').select('id, title').eq('job_id', id).eq('customer_visible', true).eq('status', 'resolved'),
      supabase.from('material_selections').select('id, title, decide_by, ordered_at, selected_option_id, status').eq('job_id', id).not('sent_at', 'is', null),
    ]).then(([phases, events, updates, cos, invoices, questions, fixes, sels]) => {
      if (!live) return;
      setData({
        phases: phases.data || [], events: events.data || [], update: updates.data?.[0] || null,
        changeOrders: cos.data || [], invoices: invoices.data || [], questions: questions.data || [],
        fixes: fixes.data || [],
        selections: (sels.data || []).map(x => ({ name: x.title, decide_by: x.decide_by, ordered_at: x.ordered_at, chosen: !!x.selected_option_id && x.status === 'approved' })),
      });
    });
    return () => { live = false; };
  }, [job?.job_id]);

  if (loading || !session) return <LoadingScreen />;
  if (!loaded || flag === null) return <PortalShell><p className="pt-center" role="status">Opening your project…</p></PortalShell>;
  if (flag === false) return null;
  if (!jobs.length) {
    const staff = session.user?.app_metadata?.role === 'admin';
    return (
      <PortalShell>
        <div className="pt-center">
          <h1 className="pt-headline">{staff ? 'Staff login' : 'Your home, in progress.'}</h1>
          <p>{staff ? EMPTY.staffAccount : EMPTY.noProjects}</p>
          {!staff && <p><a className="pt-go" href={OFFICE_TEL}>Call {OFFICE_PHONE}</a></p>}
        </div>
      </PortalShell>
    );
  }
  if (!job) return <PortalShell jobs={jobs}><p className="pt-center" role="status">Opening your project…</p></PortalShell>;
  if (!data) return <PortalShell jobs={jobs} job={job}><p className="pt-center" role="status">Opening your project…</p></PortalShell>;

  const stageLabel = customerStage(job, today) || '';
  const counter = dayCount({ startDate: job.start_date, today, phases: data.phases });
  const { kicker, headline } = nowHeadline({ job, today, latestUpdate: data.update, counter, stageLabel });
  const need = pickNeed({ job, today, signHref: `/jobs/${job.job_id}/sign`, changeOrders: data.changeOrders, invoices: data.invoices, questions: data.questions, selections: data.selections || [], fixes: data.fixes || [], base: `/customerportal/${job.slug}` });
  const visit = pickNextVisit({ today, startDate: job.start_date, endDate: job.end_date, phases: data.phases, events: data.events });
  if (visit?.time) visit.time = clock(visit.time);
  const pendingCo = data.changeOrders.some(c => c.sent_at && !c.declined_at && !c.approved_at && !c.co_signatures?.owner?.signature);
  const openSelections = (data.selections || []).filter(x => !x.chosen && !x.ordered_at).length;
  const badges = { money: data.invoices.length || pendingCo ? 1 : 0, messages: data.questions.length, selections: openSelections };

  return (
    <PortalShell jobs={jobs} job={job} active="now" badges={badges}>
      <PasskeyOffer userId={session.user.id} />
      <p className="pt-kicker">{kicker}</p>
      <h1 className="pt-headline">{headline}</h1>
      <PhaseRibbon phases={data.phases} today={today} />
      <NeedsYou need={need} empty={EMPTY.needs} />
      <Countdown visit={visit} today={today} empty={EMPTY.visit} />
      {data.update && (
        <section className="pt-latest" aria-labelledby="latest-title">
          <h2 id="latest-title">Latest from your project</h2>
          <p>{data.update.headline || data.update.work_completed}</p>
          <p className="pt-by">Stachys · {timeAgo(data.update.sent_at || data.update.created_at)}</p>
        </section>
      )}
      {job.contract_price > 0 && <p className="pt-money">Contract total {formatMoney(Number(job.contract_price))}</p>}
      <div className="pt-links">
        <a href={`/customerportal/${job.slug}/plan`}>The plan</a>
        <a href={`/customerportal/${job.slug}/warranty`}>Warranty and issues</a>
        <a href="/customerportal/documents">Papers</a>
      </div>
    </PortalShell>
  );
}
