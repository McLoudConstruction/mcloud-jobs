'use client';
// "Later": hide something from Needs you and bring it back on a chosen day.
import { useState } from 'react';
import PopupModal from '../PopupModal';
import { laterChoices, laterProblem, dayLabel, addDays } from '../../lib/later';

export default function LaterButton({ today, what, onPick, failed = '' }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pick(day) {
    const problem = laterProblem(day, today);
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try {
      await onPick(day);
      setOpen(false); setDate('');
    } catch (err) {
      setError(`Not saved: ${err.message}. ${failed}`);
    }
    setBusy(false);
  }

  return (
    <>
      <button type="button" className="v2-link" onClick={() => { setError(''); setOpen(true); }}>Later</button>
      <PopupModal open={open} onClose={() => setOpen(false)} maxWidth={420}>
        <h3>Bring this back</h3>
        {what && <p style={{ fontSize: 13, color: 'var(--ink-soft)', margin: '0 0 12px' }}>{what}</p>}
        <div style={{ display: 'grid', gap: 8 }}>
          {laterChoices(today).map(c => (
            <button key={c.label} type="button" className="btn" disabled={busy} onClick={() => pick(c.date)} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, width: '100%' }}>
              <span>{c.label}</span><span style={{ color: 'var(--ink-soft)', fontWeight: 400 }}>{dayLabel(c.date)}</span>
            </button>
          ))}
        </div>
        <label style={{ marginTop: 14 }}>Or pick a date</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input type="date" aria-label="Bring back on" min={addDays(today, 1)} value={date} onChange={e => setDate(e.target.value)} style={{ flex: 1, minWidth: 0, margin: 0 }} />
          <button type="button" className="btn btn-primary" disabled={busy || !date} onClick={() => pick(date)}>Set</button>
        </div>
        {error && <div className="error-text" role="alert" style={{ marginTop: 10 }}>{error}</div>}
      </PopupModal>
    </>
  );
}
