'use client';
// The customer's change order: what changes, what it does to the total, and
// approve or decline. Uses the same signature and decline functions as before.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { readAppSettings } from '../../lib/appSettings';
import { buildChangeOrder, formatMoney, signedMoney, CHANGE_ORDER_TERMS } from '../../lib/billing';
import Shell from '../estimate/Shell';
import DocBackLink from '../DocBackLink';
import SignaturePad from '../SignaturePad';
import { downloadBillingPdf } from './pdfActions';

export function useChangeOrderData({ job, changeOrder, enabled }) {
  const [extra, setExtra] = useState(null);
  const jobId = job?.id;
  const load = useCallback(async () => {
    const [money, changes, settings, approval] = await Promise.all([
      supabase.from('job_financials').select('contract_price').eq('job_id', jobId).maybeSingle(),
      supabase.from('change_orders').select('*').eq('job_id', jobId),
      readAppSettings(supabase),
      changeOrder?.id ? supabase.from('change_order_approvals').select('*').eq('change_order_id', changeOrder.id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    setExtra({ contractPrice: money.data?.contract_price, changeOrders: changes.data || [], settings: settings.data || {}, approval: approval.data || null });
  }, [jobId, changeOrder?.id]);
  useEffect(() => { if (enabled && jobId) load(); }, [enabled, jobId, load, changeOrder]);
  return extra && changeOrder ? buildChangeOrder({ job, changeOrder, ...extra }) : null;
}

export default function ChangeOrderView({ job, changeOrder, onChanged }) {
  const data = useChangeOrderData({ job, changeOrder, enabled: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState(false);
  const [emailed, setEmailed] = useState(false);

  if (!data) return <Shell slim><p className="cx-center" role="status">Opening your change order…</p></Shell>;

  const amountText = signedMoney(data.amount);

  async function approve(payload) {
    if (!payload || !agreed) return;
    if (String(payload.name || '').trim().length < 2) { setError('Please type your full name above the signature.'); return; }
    setSaving(true); setError('');
    const { error: failed } = await supabase.rpc('approve_change_order', {
      target_co_id: changeOrder.id, signature_payload: { ...payload, document_version: 2 }, checkbox_accepted_in: true, amount_seen_in: data.amount,
    });
    if (failed) { setSaving(false); setError(failed.message); return; }
    // The emailed copy is best effort: the approval itself is already saved.
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/change-orders/approval-email', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ changeOrderId: changeOrder.id }) });
      if (res.ok) setEmailed(true);
    } catch { /* shown on the confirmation as "not sent" */ }
    setSaving(false);
    onChanged();
  }

  async function decline() {
    setSaving(true); setError('');
    const { error: failed } = await supabase.rpc('decline_change_order', { target_co_id: changeOrder.id, reason_in: reason.trim() || null });
    setSaving(false);
    if (failed) { setError(failed.message); return; }
    setDeclining(false);
    onChanged();
  }

  async function ask() {
    if (!question.trim()) return;
    setSaving(true); setError('');
    const { error: failed } = await supabase.from('job_questions').insert({
      job_id: job.id,
      customer_email: job.customer_email || job.billing_email || null,
      sender: 'customer',
      message: `About the change order for ${amountText}: ${question.trim()}`,
    });
    setSaving(false);
    if (failed) { setError(`Your question did not send: ${failed.message}`); return; }
    setAsked(true); setAsking(false); setQuestion('');
  }

  const open = !data.approved && !data.declined;
  const legacySignatures = data.signatures || [];
  return (
    <Shell
      company={data.company}
      back={<DocBackLink fallbackHref={job?.portal_slug ? `/customerportal/${job.portal_slug}/money` : '/customerportal/documents'} className="cx-btn cx-btn-small" />}
      actions={<button type="button" className="cx-btn cx-btn-small" onClick={() => downloadBillingPdf('changeOrder', data)}>{data.approved ? 'Save approval PDF' : 'Download PDF'}</button>}
    >
      <div className="cx-hero">
        <p className="cx-kicker">Change order, project {data.number}</p>
        <h1>{data.approved ? 'Change approved' : data.declined ? 'Declined change' : data.mandatory ? 'A required change to approve' : 'A change to approve'}</h1>
        <p>{data.dateLabel}</p>
      </div>

      {open && data.mandatory && (
        <div className="cx-notice cx-notice-warn" role="status">
          <strong>Required to continue the work.</strong>{' '}
          {data.workStopped ? 'Work is paused until this is approved. ' : ''}
          This change can not be declined. If something looks wrong, ask us a question below and we will respond quickly.
        </div>
      )}

      <section className="cx-section">
        <h2>What changes</h2>
        <p className="cx-lead cx-body-text">{data.description || 'See your project manager for details.'}</p>
        <ul className="cx-sum">
          <li><span>Project total before this change</span><span>{formatMoney(data.before)}</span></li>
          <li><span>This change</span><span>{amountText}</span></li>
          <li className="cx-sum-total"><span>{data.approved ? 'New project total' : data.declined ? 'Total if it had been approved' : 'New total if you approve'}</span><span>{formatMoney(data.after)}</span></li>
        </ul>
        <p className="cx-muted">{CHANGE_ORDER_TERMS}</p>
      </section>

      <section className="cx-section">
        <h2>{open ? 'Your approval' : 'Record'}</h2>
        {data.declined && <div className="cx-notice cx-notice-warn" role="status">You declined this change on {data.declinedLabel}. We will follow up with you.{data.declineReason && <><br />{data.declineReason}</>}</div>}

        {data.approved && (
          <div className="cx-notice cx-notice-ok" role="status">
            Approved{data.approval?.name || data.approvedByName ? ` by ${data.approval?.name || data.approvedByName}` : ''} on {data.approval?.atLabel || data.approvedLabel || 'the date shown on your signature'}.
            {data.workStopped ? ' Work can resume.' : ''} Thank you.{emailed && <><br />A copy of the approved change order is on its way to your email.</>}
            {data.approval && <><br /><span className="cx-muted">Approved amount: {signedMoney(data.approval.amount)}</span></>}
          </div>
        )}
        {legacySignatures.map(s => (
          <figure key={s.role} style={{ margin: '0 0 14px' }}>
            <img className="cx-signature" src={s.image} alt={`${s.role} signature`} />
            <figcaption>{s.role}: {s.name}, {s.dateLabel}</figcaption>
          </figure>
        ))}

        {open && !declining && (
          <div className="cx-card">
            <label className="cx-check" htmlFor="co-agree">
              <input id="co-agree" type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
              <span>I approve this change order for {amountText} and the new project total of {formatMoney(data.after)}.</span>
            </label>
            {agreed ? (
              <div style={{ marginTop: 14 }}>
                <SignaturePad label="Type your full name and sign" defaultName={job.customer_contact || job.customer_name || ''} onSave={approve} saving={saving} saveLabel={`Confirm approval ${amountText}`} />
              </div>
            ) : <p className="cx-muted" style={{ marginTop: 10 }}>Check the box above to sign.</p>}
            <div className="cx-row" style={{ marginTop: 14 }}>
              <button type="button" className="cx-btn" onClick={() => setAsking(a => !a)}>I have a question</button>
            </div>
          </div>
        )}

        {open && asking && (
          <div className="cx-card">
            <label htmlFor="co-question">Your question</label>
            <textarea id="co-question" className="cx-input" rows={3} value={question} onChange={e => setQuestion(e.target.value)} />
            <div className="cx-row">
              <button type="button" className="cx-btn cx-btn-primary" onClick={ask} disabled={saving || !question.trim()}>Send question</button>
              <button type="button" className="cx-btn" onClick={() => setAsking(false)}>Cancel</button>
            </div>
          </div>
        )}
        {asked && <div className="cx-notice cx-notice-ok" role="status">Question sent. We will get back to you shortly.</div>}

        {open && !data.mandatory && !declining && (
          <button type="button" className="cx-ask" onClick={() => setDeclining(true)}>Decline this change</button>
        )}
        {open && !data.mandatory && declining && (
          <div className="cx-card">
            <label htmlFor="co-reason">Let us know why (optional)</label>
            <textarea id="co-reason" className="cx-input" rows={3} value={reason} onChange={e => setReason(e.target.value)} />
            <div className="cx-row">
              <button type="button" className="cx-btn cx-btn-primary" onClick={decline} disabled={saving}>{saving ? 'Sending…' : 'Confirm decline'}</button>
              <button type="button" className="cx-btn" onClick={() => setDeclining(false)}>Go back</button>
            </div>
          </div>
        )}
        {error && <div className="cx-notice cx-notice-warn" role="alert">{error}</div>}
      </section>
    </Shell>
  );
}
