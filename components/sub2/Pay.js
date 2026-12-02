'use client';
// Money, for an Owner or Manager: what to sign or send, what the office has,
// and what has been paid.
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import SubShell, { useSub } from './SubShell';
import { Section, Rows, Row } from './ui';
import Waiver from './Waiver';
import Elsewhere from './Elsewhere';
import { jobName, jobLine } from './names';
import { paySummary, docState } from '../../lib/sub/logic';
import { fmtDay, fmtDayFull } from '../../lib/sub/i18n';
import { fmtMoney } from '../../lib/format';

function Pay() {
  const { t, tOr, lang, role, workOrders, waivers, jobs, summary } = useSub();
  const asked = useSearchParams().get('open');
  const [openId, setOpenId] = useState(asked);

  if (role !== 'admin') return <div className="pt-center"><p>{t('notFound')}</p><Link className="sb-btn" href="/sub-portal/dashboard">{t('tabToday')}</Link></div>;

  const pay = paySummary({ workOrders, waivers, today: new Date() });
  const docs = docState(summary);
  const open = waivers.find(w => w.id === openId);
  const order = (w, extra) => (
    <li key={w.id}><Row href={`/sub-portal/work-orders/${w.id}${extra.hash || ''}`} kind={extra.kind} title={jobName(jobs[w.job_id], t)} meta={[w.description, extra.meta].filter(Boolean).join(' · ')}
      money={fmtMoney(w.invoiced_amount ?? w.amount)} state={extra.state} tone={extra.tone} /></li>
  );
  const waiverRow = (w, signing) => (
    <li key={w.id}><Row onClick={() => setOpenId(w.id)} kind={signing ? t('doWaiver') : tOr(`waiver_${w.waiver_type}`, t('waiver'))} title={jobLine(jobs[w.job_id], t)}
      meta={signing && w.due_date ? t('signBy', { date: fmtDay(lang, w.due_date) }) : t('throughDate', { date: fmtDayFull(lang, w.through_date) })}
      money={fmtMoney(w.payment_amount)} state={t(`wst_${w.status}`)} tone={w.status === 'requested' ? 'tan' : w.status === 'rejected' ? 'amber' : 'green'} /></li>
  );
  const onYou = [...pay.toSign.map(w => waiverRow(w, true)), ...pay.needsInvoice.map(w => order(w, { kind: t('doInvoice'), hash: '#invoice' }))];

  return (
    <>
      <h1 className="sb-title">{t('payTitle')}</h1>
      <div className="sb-figs">
        <div className="sb-fig"><span>{t('waitingToBePaid')}</span><strong>{fmtMoney(pay.waitingTotal)}</strong></div>
        <div className="sb-fig"><span>{t('paidThisYear')}</span><strong>{fmtMoney(pay.paidThisYear)}</strong></div>
      </div>
      {docs.state === 'blocked' && (
        <div className="pt-need sb-need is-required">
          <p className="pt-eyebrow">{t('doDocFix')}</p>
          <p>{t('insuranceBlocked')}</p>
          <Link className="sb-btn primary" href="/sub-portal/settings#docs">{t('seeDocs')}</Link>
        </div>
      )}
      <Section title={t('waitingOnYou')}><Rows empty={t('nothingOnYou')} items={onYou} /></Section>
      {pay.withOffice.length > 0 && (
        <Section title={t('withOffice')}>
          <Rows items={pay.withOffice.map(w => order(w, { meta: w.sub_invoice_uploaded_at ? t('invoiceReceived', { date: fmtDay(lang, w.sub_invoice_uploaded_at) }) : '', state: t('inReview'), tone: 'amber' }))} />
        </Section>
      )}
      {pay.working.length > 0 && <Section title={t('underWay')}><Rows items={pay.working.map(w => order(w, { state: t(w.field_progress === 'in_progress' ? 'step_inProgress' : 'step_accepted') }))} /></Section>}
      <Section title={t('paidSection')}>
        <Rows empty={t('nothingPaid')} items={pay.paid.map(w => order(w, { meta: w.paid_at ? t('paidOn', { date: fmtDayFull(lang, w.paid_at) }) : '', state: t('step_paid'), tone: 'green' }))} />
      </Section>
      {pay.pastWaivers.length > 0 && <Section title={t('pastWaivers')}><Rows items={pay.pastWaivers.map(w => waiverRow(w, false))} /></Section>}
      {open && <Waiver key={open.id} waiver={open} onClose={() => setOpenId(null)} />}
      {openId && !open && openId === asked && <Elsewhere table="lien_waivers" id={openId} />}
    </>
  );
}

export default function PayScreen() {
  return <SubShell active="pay"><Suspense fallback={null}><Pay /></Suspense></SubShell>;
}
