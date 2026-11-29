'use client';
import { TERM_KINDS, describeTerms } from '../lib/paymentTerms';

// Edits one set of payment terms. Used for an estimate and for the company
// defaults in Settings. "value" is a clean terms object.
export default function PaymentTermsEditor({ value, onChange, total, disabled }) {
  const terms = value || { kind: 'deposit_percent', deposit_percent: 50 };
  const set = patch => onChange({ ...terms, ...patch });
  const schedule = terms.schedule || [];
  const sum = schedule.reduce((a, s) => a + (Number(s.percent) || 0), 0);

  function changeKind(kind) {
    const next = { kind, notes: terms.notes };
    if (kind === 'deposit_percent') next.deposit_percent = terms.deposit_percent ?? 50;
    if (kind === 'net_days') next.net_days = terms.net_days ?? 30;
    if (kind === 'progress') next.schedule = schedule.length ? schedule : [{ label: 'Deposit due at approval', percent: 50, deposit: true }, { label: 'Due at completion', percent: 50 }];
    onChange(next);
  }
  const number = v => (v === '' ? undefined : Number(v));
  const setRow = (i, patch) => set({ schedule: schedule.map((r, n) => (n === i ? { ...r, ...patch } : r)) });

  return (
    <div>
      <label>How the customer pays</label>
      <select value={terms.kind} onChange={e => changeKind(e.target.value)} disabled={disabled}>
        {TERM_KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}
      </select>

      {terms.kind !== 'progress' && (
        <div className="scope-line-grid" style={{ marginTop: 8 }}>
          <div>
            <label>Deposit percent</label>
            <input inputMode="decimal" value={terms.deposit_percent ?? ''} disabled={disabled} placeholder={terms.kind === 'net_days' ? 'None' : '0'}
              onChange={e => set({ deposit_percent: number(e.target.value), deposit_amount: undefined })} />
          </div>
          <div>
            <label>Or a fixed deposit ($)</label>
            <input inputMode="decimal" value={terms.deposit_amount ?? ''} disabled={disabled} placeholder="Use the percent"
              onChange={e => set({ deposit_amount: number(e.target.value.replace(/[$,]/g, '')) })} />
          </div>
          {terms.kind === 'net_days' && (
            <div>
              <label>Days to pay after invoice</label>
              <input inputMode="numeric" value={terms.net_days ?? ''} disabled={disabled} onChange={e => set({ net_days: number(e.target.value) })} />
            </div>
          )}
        </div>
      )}

      {terms.kind === 'progress' && (
        <div style={{ marginTop: 8 }}>
          {schedule.map((row, i) => (
            <div className="list-row" key={i}>
              <input value={row.label} disabled={disabled} onChange={e => setRow(i, { label: e.target.value })} placeholder="When it is due" style={{ flex: 1 }} />
              <input className="amount" inputMode="decimal" value={row.percent ?? ''} disabled={disabled} onChange={e => setRow(i, { percent: number(e.target.value) })} placeholder="%" style={{ width: 80 }} />
              <button type="button" className="row-remove" disabled={disabled} aria-label="Remove payment" onClick={() => set({ schedule: schedule.filter((_, n) => n !== i) })}>×</button>
            </div>
          ))}
          <button type="button" className="btn btn-sm" disabled={disabled} onClick={() => set({ schedule: [...schedule, { label: '', percent: 0 }] })}>+ Add payment</button>
          {Math.abs(sum - 100) > 0.001 && <div className="error-text" style={{ marginTop: 6 }}>These add up to {Math.round(sum * 100) / 100}%, not 100%.</div>}
          <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginTop: 4 }}>The first payment is collected at approval only if its name includes the word deposit.</div>
        </div>
      )}

      <label style={{ marginTop: 8 }}>Extra wording (optional)</label>
      <textarea rows={2} value={terms.notes || ''} disabled={disabled} onChange={e => set({ notes: e.target.value })} />
      <div style={{ fontSize: 12.5, marginTop: 6 }}><b>Customer reads:</b> {describeTerms(terms, total) || 'Nothing yet.'}</div>
    </div>
  );
}
