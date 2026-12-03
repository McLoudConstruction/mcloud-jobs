'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import { useRequireAuth } from '../../../lib/useAuth';
import AppShell from '../../../components/AppShell';
import GcRates from '../../../components/GcRates';
import PriceBookLight from '../../../components/v2/PriceBookLight';
import { askConfirm } from '../../../lib/dialogs';
import { COST_TYPES } from '../../../lib/constants';
import { nameKey, parseAmount } from '../../../lib/priceBook';
import LoadingScreen from '../../../components/LoadingScreen';

const TYPES = [{ value: 'material', label: 'Material' }, ...COST_TYPES];
const EMPTY = { name: '', cost_type: 'material', unit: '', unit_cost: '', margin_percent: '', trade: '' };
const PAGE = 1000;

export default function PriceBookPage() {
  const { session, loading } = useRequireAuth();
  const [items, setItems] = useState(null);
  const [defaults, setDefaults] = useState({ marginPercent: 25, taxPercent: 0 });
  const [defaultsForm, setDefaultsForm] = useState({ margin: '', tax: '' });
  const [defaultsNote, setDefaultsNote] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [showRemoved, setShowRemoved] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(200);
  const [savedAt, setSavedAt] = useState('');
  const stamp = () => setSavedAt(new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));

  const load = useCallback(async () => {
    const all = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error: err } = await supabase.from('price_book_items').select('*').order('name_key').order('id').range(from, from + PAGE - 1);
      if (err) { setError(`${err.message}. Make sure migration 194 has been run in Supabase.`); setItems([]); return; }
      all.push(...(data || []));
      if (!data || data.length < PAGE) break;
    }
    setItems(all);
  }, []);

  const loadDefaults = useCallback(async () => {
    const { data } = await supabase.from('app_settings').select('*').eq('id', 1).maybeSingle();
    const margin = data?.default_margin_percent ?? 25;
    const tax = data?.default_material_tax_percent ?? null;
    setDefaults({ marginPercent: Number(margin), taxPercent: tax === null ? 0 : Number(tax) });
    setDefaultsForm({ margin: String(Number(margin)), tax: tax === null ? '' : String(Number(tax)) });
  }, []);

  useEffect(() => { if (session) { load(); loadDefaults(); } }, [session, load, loadDefaults]);

  async function writeDefaults(values) {
    const margin = parseAmount(values.margin);
    const tax = parseAmount(values.tax);
    if (margin === null || !(margin >= 0 && margin < 100)) { setDefaultsNote('Margin must be 0 to under 100.'); return false; }
    if (tax !== null && !(tax >= 0 && tax < 100)) { setDefaultsNote('Tax must be 0 to under 100.'); return false; }
    const { data, error: err } = await supabase.from('app_settings').update({ default_margin_percent: margin, default_material_tax_percent: tax }).eq('id', 1).select('id');
    if (err || !data?.length) { setDefaultsNote(`Not saved: ${err?.message || 'you do not have access to settings.'}`); return false; }
    setDefaultsNote('Saved.');
    stamp();
    await loadDefaults();
    return true;
  }
  // Clears the margins set item by item, so every item follows the company margin.
  async function useDefaultEverywhere() {
    const own = (items || []).filter(i => i.active && i.margin_percent !== null);
    if (!own.length) return;
    if (!(await askConfirm(`Replace the margin on ${own.length} ${own.length === 1 ? 'item' : 'items'} with the company margin of ${defaults.marginPercent}%? Estimates already written are not repriced.`))) return;
    const { error: err } = await supabase.from('price_book_items').update({ margin_percent: null }).eq('active', true).not('margin_percent', 'is', null);
    if (err) { setError(err.message); return; }
    setError('');
    stamp();
    load();
  }

  // Returns an error message, or '' when saved.
  const saveItem = useCallback(async (id, patch) => {
    const { data, error: err } = await supabase.from('price_book_items').update(patch).eq('id', id).select().single();
    if (err) return err.code === '23505' ? 'Another item of this type already has that name.' : err.message;
    setItems(prev => prev.map(i => (i.id === id ? data : i)));
    stamp();
    return '';
  }, []);

  async function addItem(e) {
    e.preventDefault();
    if (adding) return;
    const cost = parseAmount(form.unit_cost);
    const margin = parseAmount(form.margin_percent);
    if (!form.name.trim()) return setError('Give the item a name.');
    if (cost === null || Number.isNaN(cost)) return setError('Enter the cost as a number.');
    if (margin !== null && !(margin >= 0 && margin < 100)) return setError('Margin must be 0 to under 100, or blank.');
    const twin = items.find(i => i.cost_type === form.cost_type && nameKey(i.name) === nameKey(form.name));
    if (twin) return setError(twin.active ? 'That item is already in the price book.' : 'That item was removed. Tick Show removed to restore it.');
    setAdding(true);
    setError('');
    const { data, error: err } = await supabase.from('price_book_items').insert({
      name: form.name.trim(), cost_type: form.cost_type, unit: form.unit.trim() || null,
      unit_cost: cost, margin_percent: margin, trade: form.trade || null,
    }).select().single();
    setAdding(false);
    if (err) return setError(err.message);
    setItems(prev => [...prev, data].sort((a, b) => a.name_key.localeCompare(b.name_key)));
    setForm(f => ({ ...EMPTY, cost_type: f.cost_type, trade: f.trade }));
    stamp();
    return true;
  }

  const shown = useMemo(() => {
    const words = nameKey(search).split(/\s+/).filter(Boolean);
    return (items || []).filter(i => (showRemoved ? !i.active : i.active)
      && (!type || i.cost_type === type)
      && words.every(w => `${i.name_key} ${(i.trade || '').toLowerCase()}`.includes(w)));
  }, [items, search, type, showRemoved]);

  if (loading || !session) return <LoadingScreen />;
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));

  return (
    <AppShell>
      <PriceBookLight
        items={items} shown={shown} types={TYPES} defaults={defaults} defaultsForm={defaultsForm} setDefaultsForm={setDefaultsForm}
        defaultsNote={defaultsNote} setDefaultsNote={setDefaultsNote} writeDefaults={writeDefaults} useDefaultEverywhere={useDefaultEverywhere}
        search={search} setSearch={setSearch} type={type} setType={setType} showRemoved={showRemoved} setShowRemoved={setShowRemoved}
        form={form} set={set} addItem={addItem} adding={adding} error={error} limit={limit} setLimit={setLimit}
        saveItem={saveItem} reload={load} savedAt={savedAt}
      />
      <div className="container container-wide lt"><GcRates /></div>
    </AppShell>
  );
}
