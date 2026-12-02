'use client';
import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import ScopeLines from './ScopeLines';
import PaymentTermsEditor from './PaymentTermsEditor';
import KitCostLines from './KitCostLines';
import { withLineIds, linesForSave } from '../lib/scopeItems';
import { normalizeTerms } from '../lib/paymentTerms';
import { CHANGE_TYPES } from '../lib/changeTypes';
import { askConfirm } from '../lib/dialogs';

// Lines inside a kit have no permanent id: applying the kit makes new ones.
const forEditor = items => withLineIds(items);
const forKit = items => linesForSave(items).map(({ id, ...rest }) => rest);

export default function KitEditor({ kit, rows, onChanged, onError }) {
  const [label, setLabel] = useState(kit.label);
  const [description, setDescription] = useState(kit.description || '');
  const [recommendation, setRecommendation] = useState(kit.recommendation_snippet || '');
  const [terms, setTerms] = useState(() => normalizeTerms(kit.payment_terms));
  const [timeline, setTimeline] = useState(kit.timeline || []);
  const [assumptions, setAssumptions] = useState((kit.terms || []).map(t => t.text).join('\n'));
  const packOf = list => (list || []).map(c => ({ ...c, scope_items: forEditor(c.scope_items) }));
  const [choices, setChoices] = useState(() => packOf(kit.choice_pack));
  const [options, setOptions] = useState(() => packOf(kit.option_pack));
  const [gc, setGc] = useState(() => (kit.general_conditions ? { ...kit.general_conditions, scope_items: forEditor(kit.general_conditions.scope_items) } : null));
  const [saved, setSaved] = useState(false);

  async function run(query, reload = true) {
    onError('');
    const { error } = await query;
    if (error) { onError(error.message); return false; }
    if (reload) await onChanged();
    return true;
  }

  async function saveKit() {
    const strip = list => list.filter(c => c.label?.trim()).map(c => ({ ...c, scope_items: forKit(c.scope_items) }));
    const lines = assumptions.split('\n').map(t => t.trim()).filter(Boolean);
    const ok = await run(supabase.from('assembly_templates').update({
      label: label.trim() || kit.label,
      description: description.trim() || null,
      recommendation_snippet: recommendation.trim() || null,
      payment_terms: terms ? normalizeTerms(terms) : null,
      timeline: timeline.filter(r => (r.label || r.detail || '').trim()),
      terms: lines.length ? lines.map(text => ({ text })) : null,
      choice_pack: choices.length ? strip(choices) : null,
      option_pack: options.length ? strip(options) : null,
      general_conditions: gc ? { ...gc, scope_items: forKit(gc.scope_items) } : null,
      updated_at: new Date().toISOString(),
    }).eq('id', kit.id));
    if (ok) { setSaved(true); setTimeout(() => setSaved(false), 3000); }
  }

  const saveItem = (row, patch) => run(supabase.from('assembly_template_items').update(patch).eq('id', row.id), false);
  const money = v => (v === '' ? null : Number(String(v).replace(/[$,]/g, '')) || null);
  const setStep = (i, patch) => setTimeline(t => t.map((r, n) => (n === i ? { ...r, ...patch } : r)));

  return (
    <div style={{ marginTop: 12 }}>
      <label>Kit name</label>
      <input value={label} onChange={e => setLabel(e.target.value)} />
      <label style={{ marginTop: 8 }}>Short description (staff only)</label>
      <input value={description} onChange={e => setDescription(e.target.value)} />

      <h4 style={{ margin: '16px 0 6px' }}>Scope lines</h4>
      <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginBottom: 6 }}>These save as you leave each box.</div>
      {rows.map(row => (
        <div key={row.id} className="scope-line">
          <div className="list-row" style={{ marginBottom: 4 }}>
            <textarea defaultValue={row.text} onBlur={e => saveItem(row, { text: e.target.value })} placeholder="What we will do" />
            <button type="button" className="row-remove" aria-label="Remove line" onClick={() => run(supabase.from('assembly_template_items').delete().eq('id', row.id))}>×</button>
          </div>
          <details>
            <summary className="scope-line-link">Details</summary>
            <div className="scope-line-details">
              <label>Detail</label>
              <textarea rows={2} defaultValue={row.detail || ''} onBlur={e => saveItem(row, { detail: e.target.value || null })} />
              <label>Note</label>
              <input defaultValue={row.note || ''} onBlur={e => saveItem(row, { note: e.target.value || null })} />
              <div className="scope-line-grid">
                <div><label>Type of change</label>
                  <select defaultValue={row.change_type || ''} onChange={e => saveItem(row, { change_type: e.target.value || null })}>
                    <option value="">None</option>
                    {CHANGE_TYPES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </select>
                </div>
                <div><label>Swatch name</label><input defaultValue={row.swatch_label || ''} onBlur={e => saveItem(row, { swatch_label: e.target.value || null })} /></div>
                <div><label>Low $ (note)</label><input inputMode="decimal" defaultValue={row.price_low ?? ''} onBlur={e => saveItem(row, { price_low: money(e.target.value) })} /></div>
                <div><label>High $ (note)</label><input inputMode="decimal" defaultValue={row.price_high ?? ''} onBlur={e => saveItem(row, { price_high: money(e.target.value) })} /></div>
              </div>
            </div>
          </details>
        </div>
      ))}
      <button type="button" className="btn btn-sm" onClick={() => run(supabase.from('assembly_template_items').insert({ template_id: kit.id, text: '', sort_order: rows.reduce((m, r) => Math.max(m, r.sort_order || 0), -1) + 1 }))}>+ Add line</button>

      <Pack title="Choices (customer picks one)" noun="Choice" list={choices} setList={setChoices} withRecommended />
      <Pack title="Options (any combination)" noun="Option" list={options} setList={setOptions} />

      <h4 style={{ margin: '16px 0 6px' }}>Costs, private</h4>
      <KitCostLines kitId={kit.id} choices={choices.filter(c => c.label?.trim())} options={options.filter(o => o.label?.trim())} />

      <h4 style={{ margin: '16px 0 6px' }}>General conditions (charged once)</h4>
      {gc ? (
        <div>
          <ScopeLines lines={gc.scope_items} onChange={scope_items => setGc({ ...gc, scope_items })} />
          <button type="button" className="scope-line-link" onClick={() => setGc(null)}>Remove general conditions</button>
        </div>
      ) : (
        <button type="button" className="btn btn-sm" onClick={() => setGc({ label: 'General conditions', description: 'Charged once for the whole project.', scope_items: [] })}>+ Add general conditions</button>
      )}

      <h4 style={{ margin: '16px 0 6px' }}>Timeline</h4>
      {timeline.map((row, i) => (
        <div key={i} className="list-row" style={{ flexWrap: 'wrap' }}>
          <input value={row.label || ''} placeholder="Week 1" style={{ width: 130, flex: 'none' }} onChange={e => setStep(i, { label: e.target.value })} />
          <input value={row.detail || ''} placeholder="What happens" style={{ flex: 1, minWidth: 140 }} onChange={e => setStep(i, { detail: e.target.value })} />
          <input inputMode="numeric" value={row.duration_days ?? ''} placeholder="Days" aria-label="Working days" style={{ width: 70, flex: 'none' }} onChange={e => setStep(i, { duration_days: e.target.value === '' ? null : Number(e.target.value.replace(/\D/g, '')) })} />
          <button type="button" className="row-remove" aria-label="Remove step" onClick={() => setTimeline(t => t.filter((_, n) => n !== i))}>×</button>
        </div>
      ))}
      <button type="button" className="btn btn-sm" onClick={() => setTimeline(t => [...t, { label: '', detail: '', duration_days: null }])}>+ Add step</button>

      <h4 style={{ margin: '16px 0 6px' }}>Payment terms</h4>
      {terms ? (
        <>
          <PaymentTermsEditor value={terms} onChange={setTerms} total={0} />
          <button type="button" className="scope-line-link" onClick={() => setTerms(null)}>Use the company default instead</button>
        </>
      ) : (
        <button type="button" className="btn btn-sm" onClick={() => setTerms({ kind: 'deposit_percent', deposit_percent: 50 })}>Set terms for this kit</button>
      )}

      <label style={{ marginTop: 16 }}>Extra assumptions and exclusions (one per line)</label>
      <textarea rows={3} value={assumptions} onChange={e => setAssumptions(e.target.value)} />
      <label style={{ marginTop: 8 }}>Recommendation sentence (for kits with Choices)</label>
      <textarea rows={2} value={recommendation} onChange={e => setRecommendation(e.target.value)} placeholder="{client_first_name}, we recommend Choice A because…" />

      <div className="section-actions" style={{ marginTop: 14 }}>
        <button type="button" className="btn btn-sm btn-primary" onClick={saveKit}>Save kit</button>
        <button type="button" className="btn btn-sm" onClick={() => run(supabase.from('assembly_templates').update({ active: !kit.active }).eq('id', kit.id))}>{kit.active ? 'Switch off' : 'Switch on'}</button>
        <button type="button" className="btn btn-sm btn-danger" onClick={async () => { if ((await askConfirm(`Delete the kit "${kit.label}"?`))) run(supabase.from('assembly_templates').delete().eq('id', kit.id)); }}>Delete kit</button>
        {saved && <span className="saved-flash">Saved.</span>}
      </div>
    </div>
  );
}

function Pack({ title, noun, list, setList, withRecommended }) {
  const set = (i, patch) => setList(l => l.map((c, n) => (n === i ? { ...c, ...patch } : c)));
  return (
    <>
      <h4 style={{ margin: '16px 0 6px' }}>{title}</h4>
      {list.map((c, i) => (
        <div key={i} style={{ border: '1px solid var(--panel-line)', borderRadius: 6, padding: 12, marginBottom: 10 }}>
          <div className="list-row">
            <input value={c.label} onChange={e => set(i, { label: e.target.value })} aria-label={`${noun} name`} style={{ flex: 1, fontWeight: 700 }} />
            <button type="button" className="row-remove" aria-label={`Remove ${noun}`} onClick={() => setList(l => l.filter((_, n) => n !== i))}>×</button>
          </div>
          <input value={c.description || ''} onChange={e => set(i, { description: e.target.value })} placeholder="Description the customer reads" />
          {withRecommended && (
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400, margin: '8px 0' }}>
              <input type="radio" style={{ width: 'auto' }} checked={!!c.recommended} onChange={() => setList(l => l.map((x, n) => ({ ...x, recommended: n === i })))} />
              Recommended
            </label>
          )}
          <div style={{ marginTop: 8 }}>
            <ScopeLines lines={c.scope_items} onChange={scope_items => set(i, { scope_items })} />
          </div>
        </div>
      ))}
      <button type="button" className="btn btn-sm" onClick={() => setList(l => [...l, { label: withRecommended ? `Choice ${String.fromCharCode(65 + l.length)}` : 'New Option', scope_items: [] }])}>+ Add {noun}</button>
    </>
  );
}
