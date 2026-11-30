'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { askConfirm } from '../lib/dialogs';
import { costTypeLabel } from '../lib/constants';
import { itemPrice, parseAmount } from '../lib/priceBook';

const money = cents => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const when = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const text = v => (v === null || v === undefined ? '' : String(v));

const draftOf = item => ({
  name: item.name, unit: text(item.unit),
  unit_cost: Number(item.unit_cost).toFixed(2),
  margin_percent: item.margin_percent === null ? '' : String(Number(item.margin_percent)),
});

export default function PriceBookRow({ item, defaults, onSave }) {
  const [draft, setDraft] = useState(() => draftOf(item));
  const editing = useRef(null);
  const [problem, setProblem] = useState('');
  const [history, setHistory] = useState(null);
  const price = itemPrice(item, defaults);

  // Pick up changes made elsewhere (an import) without overwriting the field being typed in.
  useEffect(() => {
    setDraft(d => ({ ...draftOf(item), ...(editing.current ? { [editing.current]: d[editing.current] } : {}) }));
    setHistory(null);
  }, [item.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  async function commit(key) {
    const raw = draft[key].trim();
    let value;
    if (key === 'name') {
      if (!raw) return setProblem('The name cannot be blank.');
      value = raw;
    } else if (key === 'unit') value = raw || null;
    else {
      value = parseAmount(raw);
      if (key === 'unit_cost' && (value === null || Number.isNaN(value))) return setProblem('Enter the cost as a number.');
      if (key === 'margin_percent' && value !== null && !(value >= 0 && value < 100)) return setProblem('Margin must be 0 to under 100, or blank.');
    }
    const before = item[key];
    const unchanged = typeof value === 'number' ? before !== null && Number(before) === value : (before ?? null) === value;
    setProblem('');
    if (unchanged) return;
    setProblem(await onSave(item.id, { [key]: value }));
  }

  async function toggleHistory() {
    if (history) return setHistory(null);
    const { data, error } = await supabase.from('price_book_item_history').select('*').eq('item_id', item.id).order('changed_at', { ascending: false }).limit(20);
    if (error) return setProblem(error.message);
    setHistory(data || []);
  }

  async function setActive(active) {
    if (!active && !(await askConfirm(`Remove "${item.name}" from the price book? You can restore it later.`))) return;
    setProblem(await onSave(item.id, { active }));
  }

  const field = (key, label, extra = {}) => (
    <label className="pb-cell">
      <span>{label}</span>
      <input
        value={draft[key]}
        onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))}
        onFocus={() => { editing.current = key; }}
        onBlur={() => { editing.current = null; commit(key); }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        {...extra}
      />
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
          <button type="button" className="btn btn-sm" aria-expanded={!!history} onClick={toggleHistory}>History</button>
          {item.active
            ? <button type="button" className="btn btn-sm" onClick={() => setActive(false)}>Remove</button>
            : <button type="button" className="btn btn-sm" onClick={() => setActive(true)}>Restore</button>}
        </div>
      </div>
      {problem && <div role="alert" className="error-text">{problem}</div>}
      {history && (
        <ul className="pb-history">
          {history.length === 0 && <li>No history yet.</li>}
          {history.map(h => (
            <li key={h.id}>
              {when(h.changed_at)}: {money(Math.round(Number(h.unit_cost) * 100))}{h.unit ? ` per ${h.unit}` : ''}, margin {h.margin_percent === null ? 'default' : `${Number(h.margin_percent)}%`}{h.active ? '' : ', removed'}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
