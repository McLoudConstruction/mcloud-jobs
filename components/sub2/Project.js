'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import SubShell, { useSub } from './SubShell';
import { Section, Rows, Row } from './ui';
import { agendaRow } from './Today';
import { presentWork } from './Work';
import { jobName, directionsUrl } from './names';
import { agenda, workList } from '../../lib/sub/logic';
import { fmtDayFull } from '../../lib/sub/i18n';
import { COMPANY_KEY } from '../../lib/sub/data';
import { supabase } from '../../lib/supabaseClient';

function Project() {
  const sub = useSub();
  const { t, lang, role, jobs, workOrders, punch, phases, events, requests, company, memberships, reload } = sub;
  const { jobId } = useParams();
  const job = jobs[jobId];
  const mine = workOrders.filter(w => w.job_id === jobId);

  // With more than one company on this login, show the one that has the work.
  useEffect(() => {
    if (memberships.length < 2 || mine.length) return;
    (async () => {
      const others = memberships.filter(m => m.company_id !== company.id).map(m => m.company_id);
      const { data } = await supabase.from('sub_work_orders').select('company_id').eq('job_id', jobId).in('company_id', others).limit(1);
      if (data?.[0]) { try { window.localStorage.setItem(COMPANY_KEY, data[0].company_id); } catch { /* private browsing */ } reload(); }
    })();
  }, [jobId, company.id, memberships, mine.length, reload]);

  if (!job) return <div className="pt-center"><p>{t('notFound')}</p><Link className="sb-btn" href="/sub-portal/dashboard">{t('tabToday')}</Link></div>;
  const rows = workList({ workOrders: mine, punch: punch.filter(p => p.job_id === jobId), role });
  const dates = agenda({ today: new Date(), phases: phases.filter(p => p.job_id === jobId), events: events.filter(e => e.job_id === jobId), requests: requests.filter(r => r.job_id === jobId), days: 365 });
  const fact = (label, value) => (value ? <div><dt>{label}</dt><dd>{value}</dd></div> : null);

  return (
    <>
      <Link className="sb-back" href="/sub-portal/work-orders">‹ {t('workTitle')}</Link>
      <p className="pt-kicker">{t('project')}</p>
      <h1 className="sb-title">{jobName(job, t)}</h1>
      {job.project_address && <p>{job.project_address}</p>}
      <div className="sb-actions">
        {job.project_address && <a className="sb-btn primary" href={directionsUrl(job.project_address)} target="_blank" rel="noreferrer">{t('directions')}</a>}
        <Link className="sb-btn" href={`/sub-portal/messages?job=${jobId}`}>{t('messageOffice')}</Link>
      </div>
      <Section title={t('details')}>
        <dl className="sb-facts">
          {fact(t('jobType'), job.job_type)}
          {fact(t('starts'), job.scheduled_start_date && fmtDayFull(lang, job.scheduled_start_date))}
          {fact(t('finishes'), job.expected_close_date && fmtDayFull(lang, job.expected_close_date))}
        </dl>
      </Section>
      <Section title={t('ordersOnJob')}>
        <Rows empty={t('noWork')} items={rows.map(r => {
          const p = presentWork(r, sub);
          return <li key={p.key}><Row href={p.href || `/sub-portal/punch?item=${r.id}`} kind={p.kind} red={p.red} title={p.title} meta={p.date} money={p.money} state={p.state} tone={p.tone} /></li>;
        })} />
      </Section>
      <Section title={t('scheduleOnJob')}><Rows empty={t('noDates')} items={dates.map(a => agendaRow(a, sub))} /></Section>
    </>
  );
}

export default function ProjectScreen() {
  return <SubShell active="work"><Project /></SubShell>;
}
