'use client';
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import { SERVICES_OFFERED } from '../lib/constants';
import { flagScheduleStale } from '../lib/scheduleStale';
import { askConfirm } from '../lib/dialogs';

const EMPTY_ROW = { description: '', trade: SERVICES_OFFERED[0], unit_label: '', quantity: 1, area: '' };

const ALL_TRADES = 'All';

// `trade` and `onTradeChange` are optional. When a parent passes them it
// controls which trade is showing (the Cost tab switches this to the trade of
// whichever cost line you are editing, so that trade's action list is in view).
//
// `groupId` points the card at one alternate's own action list
// (estimate_group_actions) instead of the job's (job_scope_actions). The
// job's list drives work orders and the schedule, so an alternate's work
// stays out of it until the customer includes that alternate.
export default function TradeBreakdownCard({ jobId, groupId, title, readOnly, linkHref, trade: tradeProp, onTradeChange }) {
  const table = groupId ? 'estimate_group_actions' : 'job_scope_actions';
  const [actions, setActions] = useState([]);
  const [view, setView] = useState('trade'); // 'trade' | 'area' | 'flat'
  const [selectedTrade, setSelectedTrade] = useState(ALL_TRADES);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_ROW);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    let query = supabase.from(table).select('*').eq('job_id', jobId);
    if (groupId) query = query.eq('group_id', groupId);
    const { data } = await query.order('trade', { ascending: true });
    if (data) setActions(data);
  }, [jobId, groupId, table]);

  useEffect(() => {
    load();
    const filter = groupId ? `group_id=eq.${groupId}` : `job_id=eq.${jobId}`;
    const channel = supabase.channel(`scope-actions-${groupId || jobId}`).on('postgres_changes', { event: '*', schema: 'public', table, filter }, load).subscribe();
    return () => supabase.removeChannel(channel);
  }, [jobId, groupId, table, load]);

  function update(field, value) { setForm(prev => ({ ...prev, [field]: value })); }

  function startAdd() {
    setForm(EMPTY_ROW);
    setEditingId(null);
    setShowForm(true);
  }

  function cancelForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_ROW);
    setError('');
  }

  function startEdit(a) {
    setForm({ description: a.description, trade: a.trade || SERVICES_OFFERED[0], unit_label: a.unit_label || '', quantity: a.quantity ?? 1, area: a.area || '' });
    setEditingId(a.id);
    setShowForm(true);
  }

  async function save(e) {
    e.preventDefault();
    if (!form.description.trim()) return;
    const payload = { ...form, quantity: Number(form.quantity) || 1, area: form.area.trim() || null };
    // Saving an edit on a row the plan takeoff flagged counts as a person checking it.
    if (editingId && actions.find(a => a.id === editingId)?.needs_verification) {
      payload.needs_verification = false;
      payload.verify_note = null;
    }
    let error;
    if (editingId) {
      ({ error } = await supabase.from(table).update(payload).eq('id', editingId));
    } else {
      ({ error } = await supabase.from(table).insert({ ...payload, job_id: jobId, ...(groupId ? { group_id: groupId } : {}) }));
    }
    if (error) { setError(error.message); return; }
    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_ROW);
    setError('');
    // Don't rely solely on the realtime subscription — refresh directly
    // so the change shows up immediately.
    await load();
    if (!groupId) await flagScheduleStale(jobId);
  }

  async function markVerified(id) {
    const { error } = await supabase.from(table).update({ needs_verification: false, verify_note: null }).eq('id', id);
    if (error) { setError(error.message); return; }
    await load();
  }

  async function remove(id) {
    if (!(await askConfirm('Remove this action?'))) return;
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) { setError(error.message); return; }
    await load();
    if (!groupId) await flagScheduleStale(jobId);
  }

  const grouped = actions.reduce((acc, a) => {
    const key = a.trade || 'Other';
    if (!acc[key]) acc[key] = [];
    acc[key].push(a);
    return acc;
  }, {});
  const tradesWithActions = Object.keys(grouped);
  // Every trade the app knows about, plus anything odd already on an action,
  // so the dropdown always lists the full set with a count beside each.
  const tradeOptions = [...new Set([...SERVICES_OFFERED, ...tradesWithActions])];
  const activeTrade = tradeProp || selectedTrade || ALL_TRADES;
  function chooseTrade(value) {
    setSelectedTrade(value);
    if (onTradeChange) onTradeChange(value);
  }

  const groupedByArea = actions.reduce((acc, a) => {
    const key = a.area || 'Whole job';
    if (!acc[key]) acc[key] = [];
    acc[key].push(a);
    return acc;
  }, {});
  const usesAreas = Object.keys(groupedByArea).some(k => k !== 'Whole job');

  return (
    <div className="card">
      <h3>{title || 'Exhaustive Action List & Trade Breakdown'}</h3>
      {readOnly && linkHref && (
        <div style={{ fontSize: 11.5, marginBottom: 12 }}>
          <a href={linkHref} style={{ color: 'var(--accent)', fontWeight: 600 }}>Edit on the Scope tab →</a>
        </div>
      )}

      <div className="section-actions" style={{ marginTop: 0 }}>
        <button className={`btn btn-sm ${view === 'trade' ? 'btn-primary' : ''}`} onClick={() => setView('trade')}>By Trade</button>
        {usesAreas && <button className={`btn btn-sm ${view === 'area' ? 'btn-primary' : ''}`} onClick={() => setView('area')}>By Area</button>}
        <button className={`btn btn-sm ${view === 'flat' ? 'btn-primary' : ''}`} onClick={() => setView('flat')}>Flat List</button>
        {!readOnly && !showForm && <button className="btn btn-sm" onClick={startAdd}>+ Add action</button>}
      </div>

      {!readOnly && showForm && (
        <form onSubmit={save} style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6, padding: 14, marginTop: 12 }}>
          <label>Description</label>
          <input value={form.description} onChange={e => update('description', e.target.value)} required placeholder="e.g. Detach and reset kitchen faucet" />
          <div className="two-col" style={{ marginTop: 10 }}>
            <div>
              <label>Trade</label>
              <select value={form.trade} onChange={e => update('trade', e.target.value)}>
                {SERVICES_OFFERED.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div><label>Unit</label><input value={form.unit_label} onChange={e => update('unit_label', e.target.value)} placeholder="e.g. faucet" /></div>
            <div><label>Quantity</label><input type="number" min="0" step="1" value={form.quantity} onChange={e => update('quantity', e.target.value)} /></div>
          </div>
          <div style={{ marginTop: 10 }}>
            <label>Area <span style={{ fontWeight: 400, color: 'var(--ink-soft)' }}>(optional — for jobs stepped across multiple spaces)</span></label>
            <input value={form.area} onChange={e => update('area', e.target.value)} placeholder="e.g. Bathroom 1 — leave blank if it's for the whole job" />
          </div>
          {error && <div style={{ fontSize: 12, color: '#a13f3f', marginTop: 6 }}>{error}</div>}
          <div className="section-actions">
            <button className="btn btn-primary btn-sm" type="submit">{editingId ? 'Save changes' : 'Add action'}</button>
            <button className="btn btn-sm" type="button" onClick={cancelForm}>Cancel</button>
          </div>
        </form>
      )}

      {actions.length === 0 && !showForm && (
        <div className="empty-state" style={{ marginTop: 12 }}>
          Nothing here yet — generate with AI from the scope section above, or add actions manually.
        </div>
      )}

      {actions.length > 0 && view === 'trade' && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <label htmlFor={`trade-filter-${jobId}`} style={{ margin: 0, fontSize: 11.5, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>Trade</label>
            <select id={`trade-filter-${jobId}`} value={activeTrade} onChange={e => chooseTrade(e.target.value)} style={{ maxWidth: 260 }}>
              <option value={ALL_TRADES}>All trades ({actions.length})</option>
              {tradeOptions.map(t => <option key={t} value={t}>{t} ({grouped[t]?.length || 0})</option>)}
            </select>
          </div>
          {activeTrade === ALL_TRADES ? (
            tradesWithActions.map(t => (
              <div key={t} style={{ marginBottom: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 12, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--gold)', marginBottom: 4 }}>
                  {t} <span style={{ color: 'var(--ink-soft)', fontWeight: 400, textTransform: 'none' }}>({grouped[t].length})</span>
                </div>
                {grouped[t].map(a => (
                  <ActionRow key={a.id} a={a} readOnly={readOnly} onEdit={() => startEdit(a)} onRemove={() => remove(a.id)} onVerify={() => markVerified(a.id)} />
                ))}
              </div>
            ))
          ) : (grouped[activeTrade] || []).length === 0 ? (
            <div className="empty-state" style={{ padding: '10px 0' }}>No actions for {activeTrade} yet.</div>
          ) : (
            grouped[activeTrade].map(a => (
              <ActionRow key={a.id} a={a} readOnly={readOnly} onEdit={() => startEdit(a)} onRemove={() => remove(a.id)} onVerify={() => markVerified(a.id)} />
            ))
          )}
        </div>
      )}

      {actions.length > 0 && view === 'area' && (
        <div style={{ marginTop: 14 }}>
          {Object.entries(groupedByArea).map(([area, rows]) => (
            <div key={area} style={{ marginBottom: 18 }}>
              <div style={{ fontWeight: 700, fontSize: 12, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--gold)', marginBottom: 6 }}>
                {area} <span style={{ color: 'var(--ink-soft)', fontWeight: 400, textTransform: 'none' }}>({rows.length})</span>
              </div>
              {rows.map(a => (
                <ActionRow key={a.id} a={a} showTrade readOnly={readOnly} onEdit={() => startEdit(a)} onRemove={() => remove(a.id)} onVerify={() => markVerified(a.id)} />
              ))}
            </div>
          ))}
        </div>
      )}

      {actions.length > 0 && view === 'flat' && (
        <div style={{ marginTop: 14 }}>
          {actions.map(a => (
            <ActionRow key={a.id} a={a} showTrade readOnly={readOnly} onEdit={() => startEdit(a)} onRemove={() => remove(a.id)} onVerify={() => markVerified(a.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

function ActionRow({ a, showTrade, readOnly, onEdit, onRemove, onVerify }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--line)', fontSize: 13 }}>
      <div>
        <b>{a.quantity}{a.unit_label ? ` ${a.unit_label}${a.quantity === 1 ? '' : 's'}` : ''}</b> {'\u2014'} {a.description}
        {a.needs_verification && (
          <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#8a5a00', background: '#f6e7c1', border: '1px solid #e0c57a', borderRadius: 4, padding: '1px 6px', whiteSpace: 'nowrap' }}>Needs verification</span>
        )}
        {showTrade && <div style={{ fontSize: 11, color: 'var(--ink-soft)' }}>{a.trade || 'Other'}{a.area ? ` \u00b7 ${a.area}` : ''}</div>}
        {a.needs_verification && a.verify_note && <div style={{ fontSize: 11.5, color: '#8a5a00', marginTop: 2 }}>{a.verify_note}</div>}
        {a.source === 'plan_ai' && a.sheet_ref && <div style={{ fontSize: 11, color: 'var(--ink-soft)', marginTop: 2 }}>From plans: {a.sheet_ref}</div>}
      </div>
      {!readOnly && (
        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {a.needs_verification && <button className="btn btn-sm" onClick={onVerify}>Mark verified</button>}
          <button className="btn btn-sm" onClick={onEdit}>Edit</button>
          <button className="btn btn-sm btn-danger" onClick={onRemove}>Delete</button>
        </div>
      )}
    </div>
  );
}
