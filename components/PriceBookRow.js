'use client';
import { costTypeLabel } from '../lib/constants';
import { useState } from 'react';
import { usePriceItem } from '../lib/usePriceItem';
import BookWording, { hasWording } from './BookWording';

const money = cents => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const when = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
export { money as priceMoney };

export function PriceHistory({ history }) {
  if (!history) return null;
  return (
    <ul className="pb-history">
      {history.length === 0 && <li>No history yet.</li>}
      {history.map(h => (
        <li key={h.id}>
          {when(h.changed_at)}: {money(Math.round(Number(h.unit_cost) * 100))}{h.unit ? ` per ${h.unit}` : ''}, margin {h.margin_percent === null ? 'default' : `${Number(h.margin_percent)}%`}{h.active ? '' : ', removed'}
        </li>
      ))}
    </ul>
  );
}

export default function PriceBookRow({ item, defaults, onSave }) {
  const { bind, problem, history, toggleHistory, setActive, price } = usePriceItem(item, defaults, onSave);
  const [wording, setWording] = useState(false);

  const field = (key, label, extra = {}) => (
    <label className="pb-cell">
      <span>{label}</span>
      <input {...bind(key)} {...extra} />
    </label>
  );

  return (
    <div className="pb-item">
      <div className="pb-row">
        {field('name', 'Name')}
        <div className="pb-cell"><span>Type</span><div className="pb-static">{item.cost_type === 'material' ? 'Material' : costTypeLabel(item.cost_type)}</div></div>
        {field('unit', 'Unit')}
        {field('unit_cost', 'Cost', { inputMode: 'decimal' })}
        {field('margin_percent', 'Margin %', { inputMode: 'decimal', placeholder: String(defaults.marginPercent) })}
        <div className="pb-cell"><span>Sells for</span><div className="pb-static" title={price?.taxCents ? `Includes ${money(price.taxCents)} sales tax in cost` : undefined}>{price ? money(price.sellCents) : ''}</div></div>
        <div className="pb-actions">
          {hasWording(item) && <button type="button" className="btn btn-sm" aria-expanded={wording} onClick={() => setWording(w => !w)}>Wording{item.scope_text ? ' ✓' : ''}</button>}
          <button type="button" className="btn btn-sm" aria-expanded={!!history} onClick={toggleHistory}>History</button>
          {item.active
            ? <button type="button" className="btn btn-sm" onClick={() => setActive(false)}>Remove</button>
            : <button type="button" className="btn btn-sm" onClick={() => setActive(true)}>Restore</button>}
        </div>
      </div>
      {problem && <div role="alert" className="error-text">{problem}</div>}
      {wording && <BookWording item={item} onSave={patch => onSave(item.id, patch)} />}
      <PriceHistory history={history} />
    </div>
  );
}
