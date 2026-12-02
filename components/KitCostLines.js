'use client';
// The costs a job kit brings: price book items, which part of the estimate they
// belong to, and how the quantity is worked out. Staff only.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { allRows } from '../lib/estimateBuilderData';
import { BASES } from '../lib/kitCosts';

const encode = (kind, label) => `${kind}|${label || ''}`;

export default function KitCostLines({ kitId, choices, options }) {
  const [lines, setLines] = useState(null);
  const [book, setBook] = useState([]);
  const [problem, setProblem] = useState('');
  const [name, setName] = useState('');
  const [part, setPart] = useState(choices.length ? 'all_choices|' : 'base|');

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('kit_cost_lines').select('*').eq('template_id', kitId).order('sort_order');
    if (error) { setLines(false); return; }
    setLines(data);
    try {
      setBook(await allRows(() => supabase.from('price_book_items').select('*').order('name_key').order('id')));
    } catch (err) {
      setProblem(err.message);
    }
  }, [kitId]);
  useEffect(() => { load(); }, [load]);

  if (lines === null) return null;
  if (lines === false) return <div className="eb-sub">Run migration 207 to give kits their costs.</div>;

  const parts = [
    ...(choices.length ? [['all_choices|', 'Every Choice'], ...choices.map(c => [encode('choice', c.label), c.label])] : [['base|', 'The estimate']]),
    ...options.map(o => [encode('option', o.label), `Option: ${o.label}`]),
  ];
  const items = new Map(book.map(b => [b.id, b]));
  const run = async query => {
    const { error } = await query;
    setProblem(error ? error.message : '');
    await load();
  };

  function add() {
    const item = book.find(b => b.active !== false && b.name.toLowerCase() === name.trim().toLowerCase());
    if (!item) { setProblem('Pick an item from the price book. Add new items on the Price book page first.'); return; }
    const [part_kind, part_label] = part.split('|');
    setName('');
    run(supabase.from('kit_cost_lines').insert({
      template_id: kitId, price_book_item_id: item.id, part_kind, part_label: part_label || null,
      sort_order: lines.reduce((m, l) => Math.max(m, l.sort_order || 0), 0) + 1,
    }));
  }

  const save = (id, patch) => run(supabase.from('kit_cost_lines').update(patch).eq('id', id));

  return (
    <div>
      <div className="eb-sub">These save as you go. Costs come from the price book each time the kit is used.</div>
      {lines.map(l => {
        const item = items.get(l.price_book_item_id);
        const value = encode(l.part_kind, l.part_label);
        const lost = !parts.some(([v]) => v === value);
        return (
          <div key={l.id} className="kit-cost">
            <b>{item?.name || 'Removed item'}{item && !(Number(item.unit_cost) > 0) && <span className="error-text"> · no cost yet</span>}{item?.active === false && <span className="error-text"> · removed from the price book</span>}</b>
            <select aria-label="Part" value={value} onChange={e => { const [k, n] = e.target.value.split('|'); save(l.id, { part_kind: k, part_label: n || null }); }}>
              {lost && <option value={value}>{l.part_label || l.part_kind} (not in this kit)</option>}
              {parts.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
            <input key={`${l.id}-${l.quantity}`} aria-label={l.qty_basis === 'fixed' ? 'Quantity' : 'Times the area'} inputMode="decimal" style={{ width: 80 }} defaultValue={Number(l.quantity)}
              onBlur={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0 && n !== Number(l.quantity)) save(l.id, { quantity: n }); }} />
            <select aria-label="Quantity from" value={l.qty_basis} onChange={e => save(l.id, { qty_basis: e.target.value })}>
              {BASES.map(b => <option key={b.key} value={b.key}>{b.label}</option>)}
            </select>
            <button type="button" className="row-remove" aria-label={`Remove ${item?.name || 'line'}`} onClick={() => run(supabase.from('kit_cost_lines').delete().eq('id', l.id))}>×</button>
          </div>
        );
      })}
      <div className="kit-cost">
        <input list={`kit-book-${kitId}`} value={name} placeholder="Price book item" aria-label="Price book item" style={{ flex: 1, minWidth: 180 }}
          onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <datalist id={`kit-book-${kitId}`}>{book.filter(b => b.active !== false).map(b => <option key={b.id} value={b.name} />)}</datalist>
        <select aria-label="Part for the new line" value={part} onChange={e => setPart(e.target.value)}>{parts.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
        <button type="button" className="btn btn-sm" onClick={add}>+ Add cost</button>
      </div>
      {problem && <div role="alert" className="error-text">{problem}</div>}
    </div>
  );
}
