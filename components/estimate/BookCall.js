'use client';
// "Book a 10-minute call", using the consultation hours set in Settings.
import { useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

export default function BookCall({ jobId, token, company, defaultPhone = '' }) {
  const [state, setState] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pick, setPick] = useState(null);
  const [phone, setPhone] = useState(defaultPhone);

  async function call(body) {
    const headers = { 'Content-Type': 'application/json' };
    if (!token) {
      const { data: { session } } = await supabase.auth.getSession();
      headers.Authorization = `Bearer ${session?.access_token || ''}`;
    }
    const res = await fetch('/api/estimate-call', { method: 'POST', headers, body: JSON.stringify({ jobId, token, ...body }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Something went wrong. Please call us instead.');
    return out;
  }

  async function run(body) {
    setBusy(true); setError('');
    try { setState(await call(body)); } catch (err) {
      setError(err.message);
      if (body.action === 'book') { setPick(null); call({ action: 'availability' }).then(setState, () => {}); }
    } finally { setBusy(false); }
  }

  if (!open) {
    return (
      <div className="cx-noprint">
        <button type="button" className="cx-btn" onClick={() => { setOpen(true); run({ action: 'availability' }); }}>Book a 10-minute call</button>
      </div>
    );
  }

  const callUs = <p>Call us{company?.phone ? <> at <a href={`tel:${company.phone.replace(/[^\d+]/g, '')}`}>{company.phone}</a></> : ''}{company?.email ? <> or email <a href={`mailto:${company.email}`}>{company.email}</a></> : ''}.</p>;
  return (
    <div className="cx-card cx-noprint">
      <h3>Book a 10-minute call</h3>
      {busy && !state && <p role="status">Finding open times…</p>}
      {state?.booked && <p role="status"><strong>You are booked: {state.booked}.</strong> We will call you.</p>}
      {state && !state.booked && (!state.enabled || !state.days?.length) && callUs}
      {state?.enabled && !state.booked && state.days?.map(day => (
        <div key={day.date} className="cx-row" style={{ marginBottom: 8 }}>
          {day.slots.map(s => (
            <button key={s.time} type="button" className={`cx-btn cx-btn-small${pick?.date === day.date && pick.time === s.time ? ' cx-btn-on' : ''}`} aria-pressed={pick?.date === day.date && pick.time === s.time} onClick={() => setPick({ date: day.date, time: s.time, label: s.label })}>{s.label}</button>
          ))}
        </div>
      ))}
      {pick && !state?.booked && (
        <form onSubmit={e => { e.preventDefault(); run({ action: 'book', date: pick.date, time: pick.time, phone }); }}>
          <input className="cx-input" type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Best phone number" aria-label="Best phone number" required />
          <button type="submit" className="cx-btn cx-btn-primary" disabled={busy}>{busy ? 'Booking…' : `Book ${pick.label}`}</button>
        </form>
      )}
      {error && <><p className="cx-error" role="alert">{error}</p>{callUs}</>}
      <button type="button" className="cx-ask" onClick={() => setOpen(false)}>Close</button>
    </div>
  );
}
