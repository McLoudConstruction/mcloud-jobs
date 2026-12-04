'use client';
// One invoice: what is due, paying it, payment history and PDFs. Used for
// draw invoices and for the single invoice kept on a job.
import { useCallback, useEffect, useState } from 'react';
import ProofEditor from './ProofEditor';
import ProofView from './ProofView';
import { loadProof } from '../../lib/invoiceProofData';
import { paymentCall } from '../../lib/invoiceProof';
import { supabase } from '../../lib/supabaseClient';
import { readAppSettings } from '../../lib/appSettings';
import { useDocumentAuth } from '../../lib/useDocumentAuth';
import { buildInvoice, buildReceipt, formatMoney, signedMoney } from '../../lib/billing';
import { docFilename } from '../../lib/docFilename';
import { jobHref } from '../../lib/links';
import Shell from '../estimate/Shell';
import DocBackLink from '../DocBackLink';
import SendDocModal from '../SendDocModal';
import PaymentFlow from '../PaymentFlow';
import { downloadBillingPdf, billingPdfBase64 } from './pdfActions';
import { notify } from '../../lib/dialogs';

export default function InvoicePage({ jobId, invoiceId = null }) {
  const { session, loading } = useDocumentAuth();
  const isAdmin = session?.user?.app_metadata?.role === 'admin';
  const [raw, setRaw] = useState(null);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [justSent, setJustSent] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [unsaved, setUnsaved] = useState(false);

  const load = useCallback(async () => {
    const [job, money, invoices, payments, changes, settings, proof] = await Promise.all([
      supabase.from('jobs').select('*').eq('id', jobId).maybeSingle(),
      supabase.from('job_financials').select('contract_price, invoice_amount, invoice_status').eq('job_id', jobId).maybeSingle(),
      supabase.from('invoices').select('*').eq('job_id', jobId).order('created_at'),
      supabase.from('payments').select('*').eq('job_id', jobId),
      supabase.from('change_orders').select('*').eq('job_id', jobId),
      readAppSettings(supabase),
      loadProof(jobId, invoiceId),
    ]);
    const invoice = invoiceId ? (invoices.data || []).find(i => i.id === invoiceId) : null;
    if (!job.data || (invoiceId && !invoice)) { setError('This invoice could not be found.'); return; }
    setRaw({
      job: { ...job.data, ...money.data }, invoice, invoices: invoices.data || [], payments: payments.data || [],
      changeOrders: changes.data || [], contractPrice: money.data?.contract_price, settings: settings.data || {}, proof,
    });
  }, [jobId, invoiceId]);

  useEffect(() => {
    if (!session) return undefined;
    load();
    const channel = supabase.channel(`invoice-${jobId}-${invoiceId || 'single'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices', filter: `job_id=eq.${jobId}` }, load)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [session, load, jobId, invoiceId]);

  if (loading || !session) return null;
  if (!raw) return <Shell slim><p className="cx-center" role={error ? 'alert' : 'status'}>{error || 'Opening your invoice…'}</p></Shell>;

  const data = buildInvoice(raw);
  const { job } = raw;

  async function markSent() {
    setJustSent(true);
    let failed = null;
    if (invoiceId) {
      if (raw.invoice.status === 'not_sent') {
        ({ error: failed } = await supabase.from('invoices').update({ status: 'sent', sent_at: new Date().toISOString(), invoiced_at: raw.invoice.invoiced_at || new Date().toISOString() }).eq('id', invoiceId));
      }
    } else if (job.invoice_status === 'not_sent') {
      ({ error: failed } = await supabase.from('job_financials').update({ invoice_status: 'sent' }).eq('job_id', jobId));
      if (!failed && !job.invoiced_at) ({ error: failed } = await supabase.from('jobs').update({ invoiced_at: new Date().toISOString() }).eq('id', jobId));
    }
    if (failed) notify(`The email sent, but recording it as sent did not save: ${failed.message}`);
    load();
  }

  async function syncQuickBooks() {
    setSyncing(true);
    try {
      const res = await fetch('/api/integrations/quickbooks/sync-invoice', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoiceId }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Sync failed.');
      load();
    } catch (err) {
      notify(`QuickBooks sync failed: ${err.message}`);
    } finally {
      setSyncing(false);
    }
  }

  // A send or download must carry what is on screen, with nothing half saved.
  async function ready() {
    if (!(data.amount > 0)) { await notify('This invoice is $0.00. Enter the amount on the job and save it before sending.'); return false; }
    if (unsaved) { await notify('Save the photos and completed work first.'); return false; }
    if (raw.proof.error) { await notify(`The invoice photos did not load, so it is not ready: ${raw.proof.error}`); return false; }
    return true;
  }
  const call = paymentCall(data, formatMoney);

  const receiptFor = id => buildReceipt({ job, payment: raw.payments.find(p => p.id === id), invoices: raw.invoices, settings: raw.settings });

  return (
    <Shell
      company={data.company}
      back={<DocBackLink fallbackHref={isAdmin ? jobHref(jobId, invoiceId ? 'draws' : 'finalInvoice') : '/customerportal/invoices'} className="cx-btn cx-btn-small" />}
      actions={(
        <>
          <button type="button" className="cx-btn cx-btn-small" onClick={async () => { if (await ready()) downloadBillingPdf('invoice', data); }}>Download PDF</button>
          {isAdmin && <button type="button" className="cx-btn cx-btn-small cx-btn-primary" onClick={async () => { if (await ready()) setModalOpen(true); }}>{justSent ? 'Sent' : 'Send to Customer'}</button>}
          {isAdmin && invoiceId && <button type="button" className="cx-btn cx-btn-small" onClick={syncQuickBooks} disabled={syncing}>{syncing ? 'Syncing…' : raw.invoice.qbo_invoice_id ? 'Re-sync QuickBooks' : 'Sync to QuickBooks'}</button>}
        </>
      )}
    >
      <div className="cx-hero">
        <p className="cx-kicker">Invoice, project {data.number}</p>
        <h1>{data.label}</h1>
        <p>{data.projectAddress}</p>
      </div>

      <section className="cx-section" aria-label="Amount">
        <p className="cx-kicker">{data.statusLabel}{data.status === 'paid' && data.paidLabel ? ` on ${data.paidLabel}` : ''}</p>
        <p className="cx-amount">{formatMoney(data.amountDue || data.amount)}</p>
        <p className="cx-muted">Dated {data.dateLabel}</p>
        {call && <p><strong>{call}</strong></p>}
        {data.retainage && <p>{data.retainage.percent}% retainage{data.retainage.held ? ` (${formatMoney(data.retainage.held)} held)` : ''} applies to this invoice under your contract.</p>}
        {data.status === 'processing' && <div className="cx-notice" role="status">Your payment is on its way. Bank transfers take a few business days to clear. We email a receipt when it does.</div>}
        {data.status === 'paid' && <div className="cx-notice cx-notice-ok" role="status">This invoice has been paid. Thank you.</div>}
        {data.status === 'due' && !isAdmin && data.amountDue > 0 && (
          <div className="cx-pay cx-noprint"><PaymentFlow jobId={jobId} invoiceId={invoiceId} amountDue={data.amountDue} createdBy="customer" onSuccess={load} label={data.label} /></div>
        )}
      </section>

      {data.proof && <ProofView proof={data.proof} />}
      {isAdmin && raw.proof.error && <p className="cx-notice cx-notice-warn cx-noprint" role="alert">Invoice photos did not load: {raw.proof.error}</p>}
      {isAdmin && raw.proof.available && !raw.proof.error && (
        <ProofEditor key={raw.invoice?.id || 'single'} jobId={jobId} invoiceId={invoiceId} row={raw.proof.row} commercial={data.commercial} onSaved={load} onDirty={setUnsaved} />
      )}

      {data.schedule.length > 0 && (
        <section className="cx-section">
          <h2>Payment schedule</h2>
          <ul className="cx-sum">{data.schedule.map((s, i) => <li key={i}><span>{s.label}</span><span>{s.amount}</span></li>)}</ul>
        </section>
      )}

      <section className="cx-section">
        <h2>Payment history</h2>
        {data.history.length === 0 && <p className="cx-muted">No online payments yet.</p>}
        <ul className="cx-sum">
          {data.history.map(p => (
            <li key={p.id}>
              <span>
                {p.dateLabel}, {p.method.toLowerCase()}<em>{p.invoiceLabel}{p.status === 'processing' ? ', processing' : ''}</em>
                {p.status === 'succeeded' && <button type="button" className="cx-ask cx-noprint" onClick={() => downloadBillingPdf('receipt', receiptFor(p.id))}>Download receipt</button>}
              </span>
              <span>{formatMoney(p.amount)}</span>
            </li>
          ))}
        </ul>
      </section>

      {data.money && data.money.total > 0 && (
        <section className="cx-section">
          <h2>Your project</h2>
          <ul className="cx-sum">
            <li><span>Contract</span><span>{formatMoney(data.money.contract)}</span></li>
            {data.money.approvedChanges !== 0 && <li><span>Approved change orders</span><span>{signedMoney(data.money.approvedChanges)}</span></li>}
            <li className="cx-sum-total"><span>Project total</span><span>{formatMoney(data.money.total)}</span></li>
            <li><span>Paid to date</span><span>{formatMoney(data.money.paid)}</span></li>
            <li><span>Remaining on project</span><span>{formatMoney(data.money.balance)}</span></li>
          </ul>
        </section>
      )}

      {isAdmin && (
        <SendDocModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          docLabel={`${data.label}, Project #${data.number}`}
          docType="invoice"
          customerName={job.customer_contact || job.customer_name}
          jobId={jobId}
          projectType={job.project_type}
          pdfFilename={docFilename(invoiceId ? `Invoice-${data.label}` : 'Invoice', job.customer_name)}
          buildAttachment={() => billingPdfBase64('invoice', data)}
          defaultEmail={data.client.email}
          onSendSuccess={markSent}
          completion={data.proof?.completed ? { label: data.label, amount: data.amountDue || data.amount, due: data.status !== 'paid' && data.status !== 'processing', commercial: data.commercial, photos: data.proof.photos.length } : null}
        />
      )}
    </Shell>
  );
}
