'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../lib/supabaseClient';
import { COMPLETION_LABEL } from '../lib/billingPlan';

// Rounds to the cent and drops trailing zeros in a way that's safe to
// put back into a text input (unlike toLocaleString, which would add
// thousands separators the field can't parse back out). Guards against
// both new floating-point division artifacts and any already-saved
// value from before that was rounded at the source.
function roundMoney(v) {
  if (v === null || v === undefined || v === '') return '';
  const n = Math.round(Number(v) * 100) / 100;
  return Number.isFinite(n) ? n : '';
}

export default function InvoiceCard({ job, onSave, jobId }) {
  const router = useRouter();
  const [amount, setAmount] = useState(roundMoney(job.invoice_amount ?? job.contract_price ?? ''));
  const [description, setDescription] = useState(job.invoice_description || '');
  const [status, setStatus] = useState(job.invoice_status || 'not_sent');
  const [invoicedAt, setInvoicedAt] = useState(job.invoiced_at ? job.invoiced_at.slice(0, 10) : '');

  // This "billed" total is meant to answer "how much of the contract has
  // actually gone out to the customer" — which, on a job that used draws
  // along the way, has to include those, not just this final invoice.
  // Without this, a job billed via draws before this final invoice
  // existed always showed $0 billed here, ignoring every draw already
  // sent or paid.
  const [drawsBilled, setDrawsBilled] = useState(0);
  const [completionInvoice, setCompletionInvoice] = useState(null);
  useEffect(() => {
    if (!jobId) return;
    supabase.from('invoices').select('id').eq('job_id', jobId).ilike('description', `%${COMPLETION_LABEL}%`).limit(1)
      .then(({ data }) => setCompletionInvoice(data?.[0]?.id || null));
  }, [jobId]);
  useEffect(() => {
    if (!jobId) return;
    let mounted = true;
    const load = () => supabase.from('invoices').select('amount, status').eq('job_id', jobId).neq('status', 'not_sent')
      .then(({ data }) => { if (mounted && data) setDrawsBilled(data.reduce((sum, d) => sum + Number(d.amount || 0), 0)); });
    load();
    const channel = supabase.channel(`invoice-card-draws-${jobId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices', filter: `job_id=eq.${jobId}` }, load)
      .subscribe();
    return () => { mounted = false; supabase.removeChannel(channel); };
  }, [jobId]);

  function onStatusChange(newStatus) {
    setStatus(newStatus);
    if ((newStatus === 'sent' || newStatus === 'paid') && !invoicedAt) {
      setInvoicedAt(new Date().toISOString().slice(0, 10));
    }
    if (newStatus === 'not_sent') {
      setInvoicedAt('');
    }
  }

  const [saving, setSaving] = useState(false);

  function saveOnly() {
    return onSave({
      invoice_amount: amount ? roundMoney(String(amount).replace(/[^0-9.]/g, '')) : null,
      invoice_description: description || null,
      invoice_status: status,
      invoiced_at: invoicedAt || null,
    });
  }

  // The invoice page reads what is saved, so the save has to finish first.
  async function generateInvoice() {
    setSaving(true);
    const saved = await saveOnly();
    setSaving(false);
    if (saved !== false) router.push(`/jobs/${jobId}/invoice`);
  }

  const contractTotal = job.contract_price != null ? Number(job.contract_price) : null;
  // The amount field defaults to the contract price before anything's
  // actually been invoiced (see useState above) — so it can't be used
  // directly here, or this reads as fully billed on a brand-new,
  // never-sent invoice. Nothing is actually billed until it's gone out.
  const billedAmount = (status === 'not_sent' ? 0 : (amount ? Number(amount) : 0)) + drawsBilled;

  return (
    <div className="card">
      <h3>Invoice</h3>
      {completionInvoice && (
        <div style={{ fontSize: 12.5, color: '#8a6d1d', marginBottom: 10 }}>This job bills once at completion. Send that invoice, not a second one here, so it is not billed twice.</div>
      )}
      <div className="two-col">
        <div>
          <label>Invoice amount ($)</label>
          <input value={amount} onChange={e => setAmount(e.target.value)} />
        </div>
        <div>
          <label>Status</label>
          <select value={status} onChange={e => onStatusChange(e.target.value)}>
            <option value="not_sent">Not sent</option>
            <option value="sent">Sent</option>
            <option value="paid">Paid</option>
          </select>
        </div>
      </div>
      <label>Description</label>
      <input value={description} onChange={e => setDescription(e.target.value)} placeholder="What this invoice covers" />
      <label>Invoiced date {status === 'not_sent' ? '' : '(auto-set — edit if needed)'}</label>
      <input type="date" value={invoicedAt} onChange={e => setInvoicedAt(e.target.value)} disabled={status === 'not_sent'} />
      {contractTotal != null && (
        <div style={{ fontSize: 12.5, color: 'var(--ink-soft)', marginTop: 6 }}>
          {'$' + billedAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} of {'$' + contractTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} billed
        </div>
      )}
      <div className="section-actions">
        {completionInvoice && status === 'not_sent' ? (
          <button className="btn btn-primary btn-sm" onClick={() => router.push(`/jobs/${jobId}/invoices/${completionInvoice}`)}>Open the completion invoice</button>
        ) : (
          <button className="btn btn-primary btn-sm" onClick={generateInvoice} disabled={saving}>{saving ? 'Saving…' : 'Generate Invoice'}</button>
        )}
        <button className="btn btn-sm" onClick={saveOnly}>Save</button>
      </div>
    </div>
  );
}
