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
    const [money, changes, settings] = await Promise.all([
      supabase.from('job_financials').select('contract_price').eq('job_id', jobId).maybeSingle(),
      supabase.from('change_orders').select('*').eq('job_id', jobId),
      readAppSettings(supabase),
    ]);
    setExtra({ contractPrice: money.data?.contract_price, changeOrders: changes.data || [], settings: settings.data || {} });
  }, [jobId]);
  useEffect(() => { if (enabled && jobId) load(); }, [enabled, jobId, load, changeOrder]);
  return extra && changeOrder ? buildChangeOrder({ job, changeOrder, ...extra }) : null;
}

export default function ChangeOrderView({ job, changeOrder, onChanged }) {
  const data = useChangeOrderData({ job, changeOrder, enabled: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');

  if (!data) return <Shell><p className="cx-center" role="status">Opening your change order…</p></Shell>;

  async function approve(payload) {
    if (!payload) return;
    setSaving(true); setError('');
    const { error: failed } = await supabase.rpc('save_change_order_owner_signature', { target_co_id: changeOrder.id, signature_payload: { ...payload, document_version: 2 } });
    setSaving(false);
    if (failed) { setError(`Your signature did not save: ${failed.message}`); return; }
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

  const open = !data.approved && !data.declined;
  return (
    <Shell
      company={data.company}
      back={<DocBackLink fallbackHref="/customerportal/documents" className="cx-btn cx-btn-small" />}
      actions={<button type="button" className="cx-btn cx-btn-small" onClick={() => downloadBillingPdf('changeOrder', data)}>Download PDF</button>}
    >
      <div className="cx-hero">
        <p className="cx-kicker">Change order, project {data.number}</p>
        <h1>{data.approved ? 'Approved change' : data.declined ? 'Declined change' : 'A change to approve'}</h1>
        <p>{data.dateLabel}</p>
      </div>
      <section className="cx-section">
        <h2>What changes</h2>
        <p className="cx-lead cx-body-text">{data.description || 'See your project manager for details.'}</p>
        <ul className="cx-sum">
          <li><span>Project total before this change</span><span>{formatMoney(data.before)}</span></li>
          <li><span>This change</span><span>{signedMoney(data.amount)}</span></li>
          <li className="cx-sum-total"><span>{data.approved ? 'New project total' : data.declined ? 'Total if it had been approved' : 'New total if you approve'}</span><span>{formatMoney(data.after)}</span></li>
        </ul>
        <p className="cx-muted">{CHANGE_ORDER_TERMS}</p>
      </section>

      <section className="cx-section">
        <h2>{open ? 'Your decision' : 'Record'}</h2>
        {data.declined && <div className="cx-notice cx-notice-warn" role="status">You declined this change on {data.declinedLabel}. We will follow up with you.{data.declineReason && <><br />{data.declineReason}</>}</div>}
        {data.approved && <div className="cx-notice cx-notice-ok" role="status">Approved and signed. Thank you.</div>}
        {data.signatures.map(s => (
          <figure key={s.role} style={{ margin: '0 0 14px' }}>
            <img className="cx-signature" src={s.image} alt={`${s.role} signature`} />
            <figcaption>{s.role}: {s.name}, {s.dateLabel}</figcaption>
          </figure>
        ))}
        {open && !declining && (
          <>
            <div className="cx-card">
              <SignaturePad label="Approve this change order" defaultName={job.customer_contact || job.customer_name || ''} onSave={approve} saving={saving} saveLabel={`Approve ${signedMoney(data.amount)}`} />
            </div>
            <button type="button" className="cx-ask" onClick={() => setDeclining(true)}>Decline this change</button>
          </>
        )}
        {open && declining && (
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
