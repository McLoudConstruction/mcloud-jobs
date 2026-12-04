'use client';
// Savings the client gets for taking certain scopes together.
import { appliedBundles, bundleOverlaps, offerText } from '../../lib/estimateBundles';
import { money } from './CostLines';
import MathInput from '../MathInput';

export default function BundleCard({ bundles, layout, rows, shown, locked, busy, onChange, onAdd, onDelete }) {
  const scopes = layout.list.map(l => ({ id: l.scope.id, name: l.scope.label }));
  const applied = appliedBundles(bundles, rows, shown);
  const warnings = bundleOverlaps(bundles, rows);
  const nameOf = id => scopes.find(s => s.id === id)?.name || 'a scope';
  return (
    <div className="card">
      <h3>Bundle savings</h3>
      <div className="eb-sub">Comes off the price when the client picks every scope in the bundle. General Conditions is not reduced.</div>
      {bundles.map(b => {
        const on = applied.find(a => a.id === b.id);
        return (
          <div key={b.id} className="eb-bundle">
            <div className="eb-title">
              <input className="eb-name" aria-label="Bundle name" value={b.label} disabled={locked} onChange={e => onChange(b, { label: e.target.value })} />
              {!locked && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onDelete(b)}>Delete</button>}
            </div>
            <div className="eb-checks">
              {layout.list.map(({ scope, choices }) => {
                const ticked = b.scope_ids.includes(scope.id);
                const ways = choices.map(c => c.id);
                const only = (b.choice_ids || []).find(id => ways.includes(id)) || '';
                const without = (b.choice_ids || []).filter(id => !ways.includes(id));
                return (
                  <div key={scope.id} className="eb-bundle-scope">
                    <label><input type="checkbox" checked={ticked} disabled={locked}
                      onChange={e => onChange(b, { scope_ids: e.target.checked ? [...b.scope_ids, scope.id] : b.scope_ids.filter(x => x !== scope.id), choice_ids: without })} /> {scope.label}</label>
                    {ticked && choices.length > 1 && (
                      <select aria-label={`Which Choice of ${scope.label}`} value={only} disabled={locked}
                        onChange={e => onChange(b, { choice_ids: e.target.value ? [...without, e.target.value] : without })}>
                        <option value="">Any Choice</option>
                        {choices.map(c => <option key={c.id} value={c.id}>Only {c.label}</option>)}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="eb-grid3">
              <label>Savings<MathInput value={b.value || ''} disabled={locked} onChange={v => onChange(b, { value: v })} /></label>
              <label>Kind
                <select value={b.kind} disabled={locked} onChange={e => onChange(b, { kind: e.target.value, value: '' })}>
                  <option value="amount">Dollars off</option>
                  <option value="percent">Percent off those scopes</option>
                </select>
              </label>
              <div className="eb-num"><span>{on ? 'Taken off the preview' : 'Not in the preview'}</span><b>{on ? money(on.amount) : ''}</b></div>
            </div>
            {b.scope_ids.length < 2 ? <div className="error-text">Pick at least two scopes.</div>
              : Number(b.value) > 0 && <div className="eb-sub">Client reads: {offerText(b, scopes, rows)}.</div>}
          </div>
        );
      })}
      {warnings.map(w => <div key={`${w.a.id}${w.b.id}`} className="eb-banner">{w.a.label} and {w.b.label} both include {nameOf(w.scopeId)}. A client can get both.</div>)}
      {!locked && <div className="eb-actions"><button type="button" className="btn btn-sm" disabled={busy} onClick={onAdd}>+ Bundle</button></div>}
    </div>
  );
}
