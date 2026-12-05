'use client';
// Which cards the Numbers page shows. The choice is company wide, so only an
// Owner can change it.
import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSettings, widgetEnabled } from '../lib/useSettings';
import { useStaffAuth } from '../lib/staffAuthContext';
import { DASHBOARD_WIDGET_LABELS, DASHBOARD_ORDER } from '../lib/dashboardWidgets';
import PopupModal from './PopupModal';

export default function DashboardCustomize() {
  const { role } = useStaffAuth();
  const { settings, refresh } = useSettings();
  const [draft, setDraft] = useState(null); // null means closed
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (role !== 'owner') return null;

  async function save() {
    setBusy(true); setError('');
    const { data, error: err } = await supabase.from('app_settings').update({ dashboard_widgets: draft }).eq('id', 1).select('id');
    if (err || !data?.length) { setBusy(false); setError(err?.message || 'Not saved. You do not have access to settings.'); return; }
    await refresh();
    setBusy(false);
    setDraft(null);
  }

  return (
    <>
      <button type="button" className="btn" onClick={() => { setError(''); setDraft({ ...(settings.dashboard_widgets || {}) }); }}>Customize</button>
      <PopupModal open={!!draft} onClose={() => setDraft(null)} maxWidth={460}>
        <h3 style={{ marginTop: 0 }}>Cards on this page</h3>
        {draft && DASHBOARD_ORDER.map(key => (
          <label key={key} className="set-choice">
            <input type="checkbox" checked={widgetEnabled({ dashboard_widgets: draft }, key)} onChange={e => setDraft(d => ({ ...d, [key]: e.target.checked }))} />
            <span>{DASHBOARD_WIDGET_LABELS[key]}</span>
          </label>
        ))}
        {error && <div className="error-text" role="alert">{error}</div>}
        <div className="section-actions">
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className="btn" onClick={() => setDraft(null)}>Cancel</button>
        </div>
      </PopupModal>
    </>
  );
}
