'use client';
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { supabase } from '../lib/supabaseClient';
import { fmtMoney } from '../lib/format';
import { askConfirm } from '../lib/dialogs';
import { singleInvoicePlan, canRework, COMPLETION_LABEL } from '../lib/billingPlan';

const STATUS_LABELS = { not_sent: 'Not Sent', sent: 'Sent', paid: 'Paid' };
const EMPTY_FORM = { description: '', amount: '' };

export default function DrawsCard({ jobId, autoOpen }) {
  const [draws, setDraws] = useState([]);
  const [showForm, setShowForm] = useState(false);
  // Opened by the job's Quick actions menu / a ?new=1 link.
  useEffect(() => { if (autoOpen) setShowForm(true); }, [autoOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [payments, setPayments] = useState([]);
  const [contractPrice, setContractPrice] = useState(null);
  const [editing, setEditing] = useState(null); // { id, description, amount }
  const [reworking, setReworking] = useState(false);

  const loadDraws = useCallback(async () => {
    const { data } = await supabase.from('invoices').select('*').eq('job_id', jobId).order('created_at', { ascending: true });
    if (data) setDraws(data);
    const [paid, money] = await Promise.all([
      supabase.from('payments').select('invoice_id, status').eq('job_id', jobId),
      supabase.from('job_financials').select('contract_price').eq('job_id', jobId).maybeSingle(),
    ]);
    setPayments(paid.data || []);
    setContractPrice(money.data?.contract_price ?? null);
  }, [jobId]);

  useEffect(() => {
    loadDraws();
    const channel = supabase.channel(`draws-${jobId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'invoices', filter: `job_id=eq.${jobId}` }, loadDraws).subscribe();
    return () => supabase.removeChannel(channel);
  }, [jobId, loadDraws]);

  function update(field, value) { setForm(prev => ({ ...prev, [field]: value })); }

  async function addDraw(e) {
    e.preventDefault();
    if (!form.amount) return;
    setSaving(true);
    setError('');
    const { error: insertError } = await supabase.from('invoices').insert({
      job_id: jobId,
      description: form.description || `Progress Invoice ${draws.length + 1}`,
      amount: Math.round(parseFloat(form.amount) * 100) / 100,
      status: 'not_sent',
    });
    setSaving(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setForm(EMPTY_FORM);
    setShowForm(false);
    await loadDraws();
  }

  async function markPaid(d) {
    const { error: updateError } = await supabase.from('invoices').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', d.id);
    if (updateError) { setError(updateError.message); return; }
    await loadDraws();
  }

  async function deleteDraw(d) {
    if (!(await askConfirm('Delete this invoice? This cannot be undone.'))) return;
    const { error: deleteError } = await supabase.from('invoices').delete().eq('id', d.id);
    if (deleteError) { setError(deleteError.message); return; }
    await loadDraws();
  }

  const once = singleInvoicePlan({ invoices: draws, payments, contractPrice });

  async function billOnce() {
    // Read again so a payment made a moment ago is not folded in.
    const [fresh, paid] = await Promise.all([
      supabase.from('invoices').select('*').eq('job_id', jobId).order('created_at', { ascending: true }),
      supabase.from('payments').select('invoice_id, status').eq('job_id', jobId),
    ]);
    if (fresh.error || paid.error) { setError((fresh.error || paid.error).message); return; }
    const plan = singleInvoicePlan({ invoices: fresh.data || [], payments: paid.data || [], contractPrice });
    if (!plan) { await loadDraws(); return; }
    const warning = plan.sent ? ` ${plan.sent === 1 ? 'One of these was' : 'Some of these were'} already sent, so the client may have seen it. It goes back to Not Sent.` : '';
    if (!(await askConfirm(`Bill ${fmtMoney(plan.amount)} as one invoice at completion?${warning}`))) return;
    setReworking(true); setError('');
    try {
      if (plan.create) {
        const { error: insertError } = await supabase.from('invoices').insert({ job_id: jobId, description: `Invoice 1: ${COMPLETION_LABEL}`, amount: plan.amount, status: 'not_sent' });
        if (insertError) throw insertError;
      } else {
        const before = plan.keep;
        const { error: updateError } = await supabase.from('invoices')
          .update({ description: plan.description, amount: plan.amount, status: 'not_sent', sent_at: null, invoiced_at: null }).eq('id', before.id);
        if (updateError) throw updateError;
        if (plan.remove.length) {
          const { error: deleteError } = await supabase.from('invoices').delete().in('id', plan.remove.map(i => i.id));
          if (deleteError) {
            // Put the kept invoice back so nothing is counted twice.
            const { error: undoError } = await supabase.from('invoices')
              .update({ description: before.description, amount: before.amount, status: before.status, sent_at: before.sent_at, invoiced_at: before.invoiced_at }).eq('id', before.id);
            throw new Error(undoError ? `${deleteError.message}. Check the invoice amounts before sending.` : deleteError.message);
          }
        }
      }
    } catch (err) {
      setError(`Billing was not changed: ${err.message}`);
    }
    setReworking(false);
    await loadDraws();
  }

  async function saveEdit(e) {
    e.preventDefault();
    const amount = Math.round(parseFloat(String(editing.amount).replace(/[$,]/g, '')) * 100) / 100;
    if (!(amount > 0)) { setError('Enter an amount.'); return; }
    const { error: updateError } = await supabase.from('invoices').update({ description: editing.description.trim() || null, amount }).eq('id', editing.id);
    if (updateError) { setError(updateError.message); return; }
    setEditing(null); setError('');
    await loadDraws();
  }

  const onceButton = once && (
    <button type="button" className="btn btn-sm" onClick={billOnce} disabled={reworking}>{reworking ? 'Saving…' : 'Bill once at completion'}</button>
  );

  if (draws.length === 0 && !showForm) {
    return (
      <div className="card">
        <h3>Progress Invoicing</h3>
        <div className="empty-state">
          No invoices yet — these are created automatically when the job moves to Approved (Deposit + Final Payment, matching your standard contract terms), or you can add one manually below.
        </div>
        <div className="section-actions">
          <button className="btn btn-sm" onClick={() => setShowForm(true)}>+ Add a progress invoice manually</button>
          {onceButton}
        </div>
        {error && <div style={{ fontSize: 12, color: '#a13f3f', marginTop: 10 }}>{error}</div>}
      </div>
    );
  }

  const total = draws.reduce((s, d) => s + Number(d.amount || 0), 0);
  const paidTotal = draws.filter(d => d.status === 'paid').reduce((s, d) => s + Number(d.amount || 0), 0);

  return (
    <div className="card">
      <h3>Progress Invoicing</h3>
      <div style={{ fontSize: 12.5, color: 'var(--ink-soft)', marginBottom: 10 }}>
        {fmtMoney(paidTotal)} collected of {fmtMoney(total)} across {draws.length} invoice{draws.length === 1 ? '' : 's'}
      </div>
      {error && <div style={{ fontSize: 12, color: '#a13f3f', marginBottom: 10 }}>{error}</div>}

      {once && (
        <div style={{ marginBottom: 10 }}>
          {onceButton}
          <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginTop: 4 }}>Combines what is still unpaid into one invoice. Signed documents are not changed.</div>
        </div>
      )}

      {draws.map(d => (editing?.id === d.id ? (
        <form key={d.id} onSubmit={saveEdit} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
          <div className="two-col">
            <div><label>Description (say when it is due)</label><input value={editing.description} onChange={e => setEditing({ ...editing, description: e.target.value })} /></div>
            <div><label>Amount ($)</label><input inputMode="decimal" value={editing.amount} onChange={e => setEditing({ ...editing, amount: e.target.value })} /></div>
          </div>
          <div className="section-actions">
            <button className="btn btn-primary btn-sm" type="submit">Save</button>
            <button className="btn btn-sm" type="button" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div key={d.id} style={{ flexWrap: 'wrap', gap: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--line)', fontSize: 13 }}>
          <div>
            <b>{d.description || 'Progress Invoice'}</b> — {fmtMoney(d.amount)}
            <div style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>{STATUS_LABELS[d.status]}</div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <Link href={`/jobs/${jobId}/invoices/${d.id}`} className="btn btn-sm">View and add photos</Link>
            {d.status === 'not_sent' && canRework(d, payments) && <button className="btn btn-sm" onClick={() => setEditing({ id: d.id, description: d.description || '', amount: String(d.amount) })}>Edit</button>}
            {d.status === 'sent' && <button className="btn btn-sm" onClick={() => markPaid(d)}>Mark Paid</button>}
            <button className="btn btn-sm btn-danger" onClick={() => deleteDraw(d)}>Delete</button>
          </div>
        </div>
      )))}

      <div className="section-actions">
        <button className="btn btn-sm" onClick={() => setShowForm(s => !s)}>{showForm ? 'Cancel' : '+ Add another invoice'}</button>
      </div>

      {showForm && (
        <form onSubmit={addDraw} style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6, padding: 14, marginTop: 12 }}>
          <div className="two-col">
            <div><label>Description</label><input value={form.description} onChange={e => update('description', e.target.value)} placeholder="e.g. Progress Invoice 3 — Rough-in complete" /></div>
            <div><label>Amount ($)</label><input value={form.amount} onChange={e => update('amount', e.target.value)} required /></div>
          </div>
          <div className="section-actions">
            <button className="btn btn-primary btn-sm" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save invoice'}</button>
          </div>
        </form>
      )}
    </div>
  );
}
