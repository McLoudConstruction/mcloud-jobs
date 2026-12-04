'use client';
// General conditions: a percentage of the picked work, with a minimum, plus
// flat items. Items covered by the percentage are only named to the client.
import { useState } from 'react';
import { percentLines, percentPrice, flatCost, missingCost } from '../../lib/gcPercent';
import * as db from '../../lib/estimateBuilderData';
import { money } from './CostLines';
import MathInput from '../MathInput';

const num = v => (String(v).trim() === '' ? null : Number(v));
const digits = v => v.replace(/[^\d.]/g, '');

export function gcDefaults(data, companyMargin) {
  return {
    percent: Number(data.settings.gc_percent ?? 5), minimum: Number(data.settings.gc_minimum ?? 250),
    margin: Number(companyMargin), lines: percentLines(data.gcItems),
  };
}

export default function GcPercent({ data, jobId, general, subtotal, companyMargin, rules, busy, run, onRemove }) {
  const saved = (data.gc || []).find(r => r.method === 'percent');
  const start = gcDefaults(data, companyMargin);
  const config = general.row.gc_config;
  const [form, setForm] = useState(() => ({
    percent: String(config?.percent ?? start.percent), minimum: String(config?.minimum ?? start.minimum),
    margin: String(general.row.estimate_margin_percent ?? start.margin), lines: percentLines(data.gcItems, saved?.lines),
  }));
  const [dirty, setDirty] = useState(!config);
  const locked = rules.locked;
  const change = patch => { setForm(f => ({ ...f, ...patch })); setDirty(true); };
  const set = (key, patch) => change({ lines: form.lines.map(l => (l.key === key ? { ...l, ...patch } : l)) });

  const margin = num(form.margin) ?? start.margin;
  const flat = flatCost(form.lines);
  const missing = missingCost(form.lines);
  const flatPrice = margin >= 0 && margin < 100 ? Math.round((flat / (1 - margin / 100)) * 100) / 100 : 0;
  const total = percentPrice({ percent: num(form.percent) || 0, minimum: num(form.minimum) || 0, flat_price: flatPrice }, subtotal);

  const save = () => run(async () => {
    await db.saveGcPercent(jobId, {
      percent: num(form.percent) ?? start.percent, minimum: num(form.minimum) ?? 0, margin,
      lines: form.lines.map(l => ({ ...l, qty: num(l.qty ?? 1) ?? 1, unit_cost: num(l.unit_cost ?? '') })),
    });
    setDirty(false);
  });

  const group = (treatment, title) => (
    <>
      <h4>{title}</h4>
      {form.lines.filter(l => l.treatment === treatment).map(l => (
        <div key={l.key} className="eb-gc-row">
          <label className="eb-gc-on"><input type="checkbox" checked={!!l.on} disabled={locked} onChange={e => set(l.key, { on: e.target.checked })} />
            {l.key.startsWith('custom-')
              ? <input aria-label="Item name" value={l.label} disabled={locked} onChange={e => set(l.key, { label: e.target.value })} />
              : <span>{l.label}</span>}
          </label>
          {treatment === 'flat' && (
            <>
              <label><span>Qty</span><MathInput value={l.qty ?? 1} disabled={locked || !l.on} onChange={v => set(l.key, { qty: digits(v) })} /></label>
              <label><span>Your cost each</span><MathInput value={l.unit_cost ?? ''} disabled={locked || !l.on} onChange={v => set(l.key, { unit_cost: digits(v) })} /></label>
              {l.on && missing.includes(l) && <div className="error-text eb-gc-note">Needs your cost</div>}
            </>
          )}
        </div>
      ))}
      {!locked && (
        <button type="button" className="scope-line-link" onClick={() => change({ lines: [...form.lines, { key: `custom-${Date.now()}`, label: '', treatment, on: true, qty: 1, unit_cost: null }] })}>+ Add an item</button>
      )}
    </>
  );

  return (
    <div className="card">
      <h3>General Conditions</h3>
      <div className="eb-grid3">
        <label>Percent of picked work<MathInput value={form.percent} disabled={locked} onChange={v => change({ percent: digits(v) })} /></label>
        <label>Minimum for the percentage<MathInput value={form.minimum} disabled={locked} onChange={v => change({ minimum: digits(v) })} /></label>
        <label>Margin % on flat items<MathInput value={form.margin} disabled={locked} onChange={v => change({ margin: digits(v) })} /></label>
      </div>
      {group('percent', 'Covered by the percentage')}
      {group('flat', 'Flat charges')}
      <div className="eb-grid3 eb-totals">
        <div className="eb-num"><span>Flat items, your cost</span><b>{money(flat)}</b></div>
        <div className="eb-num"><span>Client sees</span><b>{missing.length ? 'Needs costs' : money(total)}</b></div>
      </div>
      {!locked && (
        <div className="eb-actions">
          <button type="button" className="btn btn-sm btn-primary" disabled={busy || !dirty} onClick={save}>{dirty ? 'Save General Conditions' : 'Saved'}</button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={onRemove}>Delete</button>
        </div>
      )}
    </div>
  );
}
