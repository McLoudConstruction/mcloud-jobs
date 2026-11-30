'use client';
// One price book row being edited: what is typed, saving on the way out, history
// and removing. Shared by both layouts.
import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabaseClient';
import { askConfirm } from './dialogs';
import { itemPrice, parseAmount } from './priceBook';

const text = v => (v === null || v === undefined ? '' : String(v));

const draftOf = item => ({
  name: item.name, unit: text(item.unit),
  unit_cost: Number(item.unit_cost).toFixed(2),
  margin_percent: item.margin_percent === null ? '' : String(Number(item.margin_percent)),
});

export function usePriceItem(item, defaults, onSave) {
  const [draft, setDraft] = useState(() => draftOf(item));
  const editing = useRef(null);
  const skip = useRef(false);
  const [problem, setProblem] = useState('');
  const [history, setHistory] = useState(null);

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

  // Everything an input needs. Enter saves; Escape puts the saved value back.
  const bind = key => ({
    value: draft[key],
    onChange: e => { const v = e.target.value; setDraft(d => ({ ...d, [key]: v })); },
    onFocus: () => { editing.current = key; },
    onBlur: () => {
      editing.current = null;
      if (skip.current) { skip.current = false; return; }
      commit(key);
    },
    onKeyDown: e => {
      if (e.key === 'Enter') e.currentTarget.blur();
      if (e.key === 'Escape') {
        e.preventDefault();
        skip.current = true;
        setDraft(d => ({ ...d, [key]: draftOf(item)[key] }));
        setProblem('');
        e.currentTarget.blur();
      }
    },
  });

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

  return { draft, bind, problem, setProblem, history, toggleHistory, setActive, price: itemPrice(item, defaults), save: patch => onSave(item.id, patch).then(setProblem) };
}
