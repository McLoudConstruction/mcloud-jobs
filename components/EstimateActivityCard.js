'use client';
// For staff: whether the customer approved, and what they have looked at.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { summarizeEngagement, secondsLabel, VIEWER_LABELS } from '../lib/engagement';
import { formatMoney } from '../lib/paymentTerms';
import { askText } from '../lib/dialogs';

const when = v => (v ? new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

export default function EstimateActivityCard({ job, jobId, onChanged }) {
  const [approvals, setApprovals] = useState([]);
  const [events, setEvents] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    // Both come back empty until migrations 187 and 188 have been run.
    const [a, e] = await Promise.all([
      supabase.from('estimate_approvals').select('*').eq('job_id', jobId).order('approved_at', { ascending: false }),
      supabase.from('estimate_engagement_events').select('*').eq('job_id', jobId).order('created_at', { ascending: false }).limit(2000),
    ]);
    setApprovals(a.data || []);
    setEvents(e.data || []);
  }, [jobId]);

  useEffect(() => { load(); }, [load, job?.estimate_approved_at]);

  const active = approvals.find(a => a.status === 'active');
  const seen = summarizeEngagement(events);
  const waiting = !active && job?.estimate_approval_required;
  if (!approvals.length && !events.length && !waiting) return null;

  async function voidApproval() {
    const reason = (await askText('Why is this approval being voided? This is kept on record, and unpaid invoices it created are removed.'));
    if (!reason || !reason.trim()) return;
    setBusy(true);
    setError('');
    const { error: failed } = await supabase.rpc('void_estimate_approval', { target_approval_id: active.id, reason: reason.trim() });
    setBusy(false);
    if (failed) { setError(failed.message); return; }
    await load();
    await onChanged?.();
  }

  return (
    <div className="card">
      <h3>Customer activity</h3>
      {active ? (
        <>
          <p style={{ margin: '0 0 8px' }}>
            <b>Approved {when(active.approved_at)}</b> by {active.signature?.name} for {formatMoney(active.total)}
            {Number(active.deposit_amount) > 0 ? `. Deposit ${formatMoney(active.deposit_amount)}.` : '. No deposit.'}
          </p>
          {active.signature?.signature && <img src={active.signature.signature} alt="Approval signature" style={{ maxWidth: 220, background: '#fff', borderRadius: 4 }} />}
          <div className="section-actions">
            <button type="button" className="btn btn-sm" onClick={voidApproval} disabled={busy}>{busy ? 'Voiding…' : 'Void approval'}</button>
          </div>
        </>
      ) : waiting ? <p style={{ margin: '0 0 8px' }}>Sent. Waiting for the customer to approve.</p> : null}
      {approvals.filter(a => a.status === 'void').map(a => (
        <div key={a.id} style={{ fontSize: 12, color: 'var(--ink-soft)' }}>Approval of {when(a.approved_at)} voided by {a.voided_by}: {a.void_reason}</div>
      ))}
      {error && <div style={{ fontSize: 12.5, color: '#a13f3f', marginTop: 8 }}>{error}</div>}

      {events.length > 0 && (
        <div style={{ fontSize: 13, marginTop: 12 }}>
          <div>
            Opened {seen.opens} time{seen.opens === 1 ? '' : 's'}{seen.lastOpened ? `, last ${when(seen.lastOpened)}` : ''}
            {Object.keys(seen.viewers).length > 0 && ` (${Object.entries(seen.viewers).map(([k, n]) => `${VIEWER_LABELS[k]}: ${n}`).join(', ')})`}
            {seen.downloads > 0 && `. PDF downloaded ${seen.downloads} time${seen.downloads === 1 ? '' : 's'}`}.
          </div>
          {seen.choices.length > 0 && <div style={{ marginTop: 6 }}><b>Time on each Choice:</b> {seen.choices.map(c => `${c.label}: ${secondsLabel(c.seconds)}`).join(', ')}</div>}
          {seen.clicks.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <b>Items opened</b>
              <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{seen.clicks.slice(0, 8).map(c => <li key={c.label}>{c.label}{c.count > 1 ? ` (${c.count} times)` : ''}</li>)}</ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
