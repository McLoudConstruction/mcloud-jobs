'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import SubShell, { useSub } from './SubShell';
import { Section, Dialog } from './ui';
import { Progress, WorkPhotos } from './parts';
import PathToPayment from './PathToPayment';
import Invoice from './Invoice';
import Elsewhere from './Elsewhere';
import SignaturePad from '../SignaturePad';
import { signWords } from './signWords';
import { jobName, directionsUrl } from './names';
import { workOrderStep } from '../../lib/sub/logic';
import { fmtDayFull } from '../../lib/sub/i18n';
import { fmtMoney } from '../../lib/format';
import { supabase } from '../../lib/supabaseClient';

function Accept({ workOrder, job }) {
  const { t, reload } = useSub();
  const [signing, setSigning] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(name, args, close) {
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc(name, args);
    setBusy(false);
    if (err) { setError(err.message); return; }
    close(false);
    reload();
  }

  return (
    <>
      <div className="sb-foot">
        <button type="button" className="sb-btn primary big" onClick={() => { setError(''); setSigning(true); }}>{t('signAccept')}</button>
        <Link className="sb-btn" href={`/sub-portal/messages?job=${workOrder.job_id}`}>{t('askQuestion')}</Link>
        <button type="button" className="sb-btn danger" onClick={() => { setError(''); setDeclining(true); }}>{t('decline')}</button>
      </div>
      {signing && (
        <Dialog title={t('signTitle')} onClose={() => setSigning(false)}>
          <p>{jobName(job, t)} · <span className="sb-money">{fmtMoney(workOrder.amount)}</span></p>
          <p className="sb-muted sb-small">{t('signConfirm')}</p>
          <SignaturePad label={t('yourSignature')} saved={null} saving={busy} showTitle requireName requireTitle titlePlaceholder={t('sigTitle')} words={signWords(t)} saveLabel={t('submitAccept')}
            onSave={payload => run('accept_work_order', { target_work_order_id: workOrder.id, signature_payload: payload }, setSigning)} />
          {error && <p className="sb-error" role="alert">{error}</p>}
          <div className="sb-actions"><button type="button" className="sb-link" onClick={() => setSigning(false)}>{t('cancel')}</button></div>
        </Dialog>
      )}
      {declining && (
        <Dialog title={t('declineTitle')} onClose={() => setDeclining(false)}>
          <label htmlFor="declineReason">{t('declineReason')}</label>
          <textarea id="declineReason" value={reason} onChange={e => setReason(e.target.value)} />
          {error && <p className="sb-error" role="alert">{error}</p>}
          <div className="sb-actions">
            <button type="button" className="sb-btn danger" disabled={busy} onClick={() => run('decline_work_order', { target_work_order_id: workOrder.id, reason: reason.trim() || null }, setDeclining)}>{busy ? t('sending') : t('declineConfirm')}</button>
            <button type="button" className="sb-btn" onClick={() => setDeclining(false)}>{t('cancel')}</button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function WorkOrder() {
  const sub = useSub();
  const { t, lang, role, workOrders, jobs } = sub;
  const { workOrderId } = useParams();
  const wo = workOrders.find(w => w.id === workOrderId);
  const found = !!wo;
  useEffect(() => { if (found && window.location.hash === '#invoice') document.getElementById('invoice')?.scrollIntoView(); }, [found]);
  if (!wo) return <Elsewhere table="sub_work_orders" id={workOrderId} />;

  const admin = role === 'admin';
  const job = jobs[wo.job_id];
  const step = workOrderStep(wo, role);
  const scope = Array.isArray(wo.included_scope_items) ? wo.included_scope_items : [];
  const fact = (label, value) => (value ? <div><dt>{label}</dt><dd>{value}</dd></div> : null);

  return (
    <>
      <Link className="sb-back" href="/sub-portal/work-orders">‹ {t('workTitle')}</Link>
      <p className="pt-kicker">{t('workOrder')}{wo.trade ? ` · ${wo.trade}` : ''} · {t(`step_${step}`)}</p>
      <h1 className="sb-title">{jobName(job, t)}</h1>
      {wo.description && <p><strong>{wo.description}</strong></p>}
      {job?.project_address && <p><a href={directionsUrl(job.project_address)} target="_blank" rel="noreferrer">{job.project_address}</a></p>}
      {admin && wo.amount != null && <p className="sb-amount">{fmtMoney(wo.amount)}</p>}
      {wo.status === 'declined' && <div className="pt-banner"><strong>{t('declinedNote')}</strong>{wo.decline_reason && <p className="sb-pre" style={{ margin: '4px 0 0' }}>{wo.decline_reason}</p>}</div>}
      {!admin && wo.status === 'issued' && <p className="pt-banner">{t('onlyOwnerSigns')}</p>}

      {admin && wo.status !== 'declined' && <Section title={t('pathTitle')}><PathToPayment workOrder={wo} /></Section>}
      {wo.progress_open && <Section title={t('whereAt')}><Progress workOrder={wo} /></Section>}

      {(scope.length > 0 || wo.sub_notes) && (
        <Section title={t('scope')}>
          {scope.length > 0 && <ul className="sb-scope">{scope.map((s, i) => <li key={i}>{s}</li>)}</ul>}
          {wo.sub_notes && <p className="sb-pre" style={{ marginTop: 10 }}>{wo.sub_notes}</p>}
        </Section>
      )}

      <Section title={t('details')} action={job ? <Link href={`/sub-portal/projects/${wo.job_id}`}>{t('seeProject')}</Link> : null}>
        <dl className="sb-facts">
          {fact(t('dueDate'), wo.due_date && fmtDayFull(lang, wo.due_date))}
          {fact(t('jobType'), job?.job_type)}
          {fact(t('starts'), job?.scheduled_start_date && fmtDayFull(lang, job.scheduled_start_date))}
          {fact(t('finishes'), job?.expected_close_date && fmtDayFull(lang, job.expected_close_date))}
        </dl>
      </Section>

      {!['issued', 'declined'].includes(wo.status) && <Section title={t('photos')}><WorkPhotos workOrderId={wo.id} canAdd={wo.progress_open} primary={!admin} /></Section>}

      {admin && !['issued', 'declined'].includes(wo.status) && (wo.sub_invoice_filename || wo.status !== 'paid') && (
        <Section title={t('yourInvoice')} id="invoice"><Invoice workOrder={wo} /></Section>
      )}

      {admin && wo.sub_signature?.signature && (
        <Section title={t('state_done')}>
          <div className="sb-sig"><img src={wo.sub_signature.signature} alt={t('yourSignature')} /></div>
          <p className="sb-muted">{t('signedBy', { name: wo.sub_signature.name || '', date: fmtDayFull(lang, wo.sub_signature.date || wo.accepted_at) })}</p>
        </Section>
      )}

      {admin && wo.status === 'issued' ? <Accept workOrder={wo} job={job} /> : (
        <div className="sb-actions"><Link className="sb-btn" href={`/sub-portal/messages?job=${wo.job_id}`}>{t('askQuestion')}</Link></div>
      )}
    </>
  );
}

export default function WorkOrderScreen() {
  return <SubShell active="work"><WorkOrder /></SubShell>;
}
