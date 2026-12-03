'use client';
// Today. An Owner or Manager sees what is waiting on them. A crew login sees
// the job in front of them.
import { useState } from 'react';
import Link from 'next/link';
import SubShell, { useSub } from './SubShell';
import { Section, Rows, Row } from './ui';
import { Progress, WorkPhotos, PunchDetail } from './parts';
import PasswordNudge from './PasswordNudge';
import { describe, dueText } from './describe';
import { jobName, jobLine, directionsUrl } from './names';
import { todoList, agenda, currentWork, docState, OPEN_PUNCH } from '../../lib/sub/logic';
import { fmtDayLong, fmtDay, fmtTime } from '../../lib/sub/i18n';

export function agendaRow(a, { lang, t, tOr, jobs }) {
  const when = a.type === 'phase'
    ? [a.ongoing ? t('now') : fmtDay(lang, a.on, { weekday: 'short', month: 'short', day: 'numeric' }), a.to !== a.from ? t('through', { date: fmtDay(lang, a.to) }) : null].filter(Boolean).join(', ')
    : [fmtDay(lang, a.on, { weekday: 'short', month: 'short', day: 'numeric' }), a.time ? fmtTime(lang, a.time) : null].filter(Boolean).join(', ');
  const what = a.type === 'phase' ? a.label || a.trade || t('workScheduled') : [tOr(`event_${a.eventType}`, t('event_other')), a.label].filter(Boolean).join(': ');
  return (
    <li key={`${a.type}-${a.id}`}>
      <Row href={a.jobId && jobs[a.jobId] && !jobs[a.jobId].bidOnly ? `/sub-portal/projects/${a.jobId}` : undefined} kind={when} title={what} meta={a.jobId ? jobLine(jobs[a.jobId], t) : null} state={a.type === 'request' ? t('req_pending') : null} tone="amber" />
    </li>
  );
}

function Week() {
  const sub = useSub();
  const { t, phases, events, requests } = sub;
  const week = agenda({ today: new Date(), phases, events, requests, days: 7 });
  return (
    <Section title={t('thisWeek')} action={<Link href="/sub-portal/calendar">{t('tabSchedule')}</Link>}>
      <Rows empty={t('nothingThisWeek')} items={week.map(a => agendaRow(a, sub))} />
    </Section>
  );
}

function OwnerToday() {
  const sub = useSub();
  const { t, lang, role, workOrders, rfps, waivers, punch, requests, summary, unread } = sub;
  const items = todoList({ role, today: new Date(), workOrders, rfps, waivers, punch, requests, summary, unread });
  const [first, ...rest] = items;
  const lead = first ? describe(first, sub) : null;
  const docs = docState(summary);
  const headline = items.length === 0 ? t('allClear') : items.length === 1 ? t('needsYouOne') : t('needsYou', { n: items.length });

  return (
    <>
      <p className="pt-kicker">{fmtDayLong(lang, new Date())}</p>
      <h1 className="sb-title">{headline}</h1>
      <PasswordNudge />
      {lead ? (
        <div className={`pt-need sb-need${lead.red ? ' is-required' : ''}`}>
          <p className="pt-eyebrow">{lead.kind}</p>
          <h2>{lead.title}</h2>
          {lead.money && <p className="sb-money">{lead.money}</p>}
          {lead.meta && <p className="sb-pre">{lead.meta}</p>}
          <Link className="sb-btn primary big" href={lead.href}>{lead.button}</Link>
        </div>
      ) : <p className="pt-quiet">{t('allClearSub')}</p>}
      <Rows items={rest.map(item => {
        const d = describe(item, sub);
        return <li key={item.key}><Row href={d.href} kind={d.kind} red={d.red} title={d.title} meta={d.meta} money={d.money} /></li>;
      })} />
      <Week />
      {docs.state !== 'unknown' && (
        <p className="pt-quiet" style={{ borderTop: '2px solid var(--ink)', marginTop: 24 }}>
          {t(docs.state === 'ok' ? 'insuranceOk' : docs.state === 'expiring' ? 'insuranceSoon' : 'insuranceBlocked')}{' '}
          <Link href="/sub-portal/settings#docs">{t('seeDocs')}</Link>
        </p>
      )}
    </>
  );
}

function CrewToday() {
  const sub = useSub();
  const { t, lang, workOrders, phases, jobs, punch, unread } = sub;
  const now = currentWork({ today: new Date(), workOrders, phases });
  const wo = now?.workOrder;
  const job = wo ? jobs[wo.job_id] : null;
  const todo = punch.filter(p => OPEN_PUNCH.includes(p.status));
  const [openItem, setOpenItem] = useState(null);
  const others = workOrders.filter(w => ['accepted', 'completed'].includes(w.status) && w.id !== wo?.id && w.field_progress !== 'completed');
  const scope = Array.isArray(wo?.included_scope_items) ? wo.included_scope_items : [];

  return (
    <>
      <p className="pt-kicker">{fmtDayLong(lang, new Date())}{wo ? ` · ${t(now.today ? 'yourJob' : 'yourNextJob')}` : ''}</p>
      {wo ? (
        <>
          <h1 className="sb-title">{jobName(job, t)}</h1>
          {job?.project_address && <p>{job.project_address}</p>}
          <p className="sb-pre sb-muted">{wo.description}</p>
          {wo.sub_notes && <p className="sb-pre">{wo.sub_notes}</p>}
          <div className="sb-actions">
            {job?.project_address && <a className="sb-btn primary big" href={directionsUrl(job.project_address)} target="_blank" rel="noreferrer">{t('directions')}</a>}
            <Link className="sb-btn big" href={`/sub-portal/messages?job=${wo.job_id}`}>{t('messageOffice')}{unread ? ` (${unread})` : ''}</Link>
          </div>
          {wo.progress_open && (
            <Section title={t('whereAt')}><Progress workOrder={wo} /></Section>
          )}
          <Section title={t('photos')}><WorkPhotos workOrderId={wo.id} canAdd={wo.progress_open} primary /></Section>
          {scope.length > 0 && <Section title={t('scope')}><ul className="sb-scope">{scope.map((s, i) => <li key={i}>{s}</li>)}</ul></Section>}
          <p><Link href={`/sub-portal/work-orders/${wo.id}`}>{t('openWorkOrder')}</Link></p>
        </>
      ) : (
        <>
          <h1 className="sb-title">{t('noJob')}</h1>
          <p className="pt-quiet">{t('noJobSub')}</p>
          <div className="sb-actions"><Link className="sb-btn" href="/sub-portal/messages">{t('messageOffice')}{unread ? ` (${unread})` : ''}</Link></div>
        </>
      )}
      <PasswordNudge />
      {todo.length > 0 && (
        <Section title={t('punchItems')}>
          <Rows items={todo.map(p => (
            <li key={p.id}>
              <Row onClick={() => setOpenItem(openItem === p.id ? null : p.id)} expanded={openItem === p.id} kind={p.priority === 'urgent' ? t('urgent') : null} red title={p.title}
                meta={[jobLine(jobs[p.job_id], t), dueText(lang, t, p.due_date)].filter(Boolean).join(' · ')} state={t(`step_${p.status}`)} tone="tan" />
              {openItem === p.id && <PunchDetail item={p} />}
            </li>
          ))} />
        </Section>
      )}
      {others.length > 0 && (
        <Section title={t('filterOrders')}>
          <Rows items={others.map(w => <li key={w.id}><Row href={`/sub-portal/work-orders/${w.id}`} title={jobName(jobs[w.job_id], t)} meta={w.description} /></li>)} />
        </Section>
      )}
      <Week />
    </>
  );
}

function Today() {
  const { role } = useSub();
  return role === 'admin' ? <OwnerToday /> : <CrewToday />;
}

export default function TodayScreen() {
  return <SubShell active="today"><Today /></SubShell>;
}
