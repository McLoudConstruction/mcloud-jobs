'use client';
// Calendar, Consultations: what the website chat assistant and estimate calls
// have booked (owner only).
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { DEFAULT_TZ, slotLabel } from '../lib/consultSlots';
import { askConfirm } from '../lib/dialogs';

const muted = { fontSize: 12, color: 'var(--ink-soft)' };

export default function ConsultBookings() {
  const [tz, setTz] = useState(DEFAULT_TZ);
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [app, res] = await Promise.all([
      supabase.from('app_settings').select('timezone').eq('id', 1).maybeSingle(),
      supabase
        .from('consult_bookings')
        .select('*, opportunities(contact_name, contact_phone, contact_email, address, project)')
        .eq('status', 'booked')
        .gte('starts_at', new Date(Date.now() - 6 * 3600 * 1000).toISOString())
        .order('starts_at'),
    ]);
    setTz(app.data?.timezone || DEFAULT_TZ);
    if (res.error) setError(res.error.message);
    setBookings(res.data || []);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function cancelBooking(b) {
    if (!(await askConfirm('Cancel this consultation? The time opens up again. Let the customer know yourself.'))) return;
    const { error: cancelError } = await supabase.from('consult_bookings').update({ status: 'canceled' }).eq('id', b.id);
    if (cancelError) { setError(cancelError.message); return; }
    if (b.opportunity_id) {
      await supabase
        .from('opportunities')
        .update({ bid_walk_scheduled_at: null })
        .eq('id', b.opportunity_id)
        .eq('bid_walk_scheduled_at', b.starts_at);
    }
    load();
  }

  return (
    <div className="card">
      <h3>Upcoming consultations</h3>
      {error && <div className="error-text" role="alert">{error}</div>}
      {!bookings && <div style={muted}>Loading…</div>}
        {bookings?.length === 0 && <div style={muted}>None upcoming.</div>}
        {(bookings || []).map(b => {
          // Calls booked from an estimate carry their details in the note.
          const o = b.opportunities || (b.note ? { contact_name: b.note } : {});
          return (
            <div key={b.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid var(--line)' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{slotLabel(new Date(b.starts_at), tz)}</div>
                <div>{o.contact_name || 'Unknown'}{o.project ? `, ${o.project}` : ''}</div>
                <div style={muted}>
                  {[o.address, o.contact_phone, o.contact_email].filter(Boolean).join(' · ')}
                </div>
              </div>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => cancelBooking(b)}>Cancel</button>
            </div>
          );
        })}
    </div>
  );
}
