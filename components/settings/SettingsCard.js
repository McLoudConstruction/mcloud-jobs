'use client';
// One settings card that loads and saves its own app_settings columns, so each
// card has its own Save button.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useSettings } from '../../lib/useSettings';

// parse turns the saved row into form values. prepare turns form values into
// the columns to write, and throws with a message when something is wrong.
export function useSection(fields, { parse, prepare } = {}) {
  const [values, setValues] = useState(null);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState('');
  const { refresh } = useSettings();
  // Callers may pass a new array each render. Loading depends on the names only,
  // or the card would reload over whatever is being typed.
  const columns = fields.join(',');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('app_settings').select(columns).eq('id', 1).maybeSingle();
    if (err) { setError(`${err.message}. Make sure the latest migrations have been run.`); return; }
    const next = parse ? parse(data || {}) : data || {};
    setValues(next);
    setSaved(next);
  // parse is fixed for the life of a card.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns]);

  useEffect(() => { load(); }, [load]);

  async function save() {
    setError('');
    let patch;
    try {
      patch = prepare ? prepare(values) : Object.fromEntries(fields.map(f => [f, values[f]]));
    } catch (err) {
      setError(err.message);
      return;
    }
    setBusy(true);
    const { data, error: err } = await supabase.from('app_settings').update(patch).eq('id', 1).select('id');
    setBusy(false);
    if (err || !data?.length) { setError(err?.message || 'Not saved. You do not have access to settings.'); return; }
    setSaved(values);
    setFlash('Saved');
    setTimeout(() => setFlash(''), 2500);
    refresh();
  }

  const dirty = !!values && !!saved && JSON.stringify(values) !== JSON.stringify(saved);
  return { values, set: (k, v) => setValues(prev => ({ ...prev, [k]: v })), save, busy, error, flash, dirty };
}

export function SettingsCard({ title, intro, section, children, actions, after }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      {intro && <div className="set-intro">{intro}</div>}
      {!section.values && !section.error && <div className="set-intro">Loading…</div>}
      {section.values && (
        <>
          {children}
          {section.error && <div className="error-text" role="alert" style={{ marginTop: 10 }}>{section.error}</div>}
          <div className="section-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={section.save} disabled={section.busy || !section.dirty}>{section.busy ? 'Saving…' : 'Save'}</button>
            {actions}
            {section.flash && <span className="saved-flash" role="status">{section.flash}</span>}
          </div>
          {after}
        </>
      )}
      {!section.values && section.error && <div className="error-text" role="alert">{section.error}</div>}
    </div>
  );
}

export function Check({ checked, onChange, children, help }) {
  return (
    <label className="set-choice">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span>{children}{help && <small>{help}</small>}</span>
    </label>
  );
}

export function Radio({ name, checked, onChange, children, help }) {
  return (
    <label className="set-choice">
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      <span>{children}{help && <small>{help}</small>}</span>
    </label>
  );
}
