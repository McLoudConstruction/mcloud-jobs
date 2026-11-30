'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { supabase } from '../lib/supabaseClient';
import TradeBreakdownCard from './TradeBreakdownCard';
import MaterialImageChooser from './MaterialImageChooser';
import { SERVICES_OFFERED, COST_TYPES, costTypeLabel } from '../lib/constants';
import { authedFetch } from '../lib/aiFetch';
import { useContractMinimumSetting } from '../lib/contractMinimum';
import { costSummary, lineTotal } from '../lib/estimateTotals';
import { attachCosts } from '../lib/costFields';
import { targetPrice } from '../lib/estimatePrice';
import { useEstimateBuilderSettings } from '../lib/useEstimateBuilderSettings';

function fmtMoney(v) {
  if (v === null || v === undefined || v === '') return '$0.00';
  return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// In multi-option mode, every cost item (material or subcontractor line)
// belongs to one scope option — job_estimate_items.option_id — and each
// option carries its own margin/sales-tax percent and its own computed
// price (estimate_scope_options.price/projected_cost), same fields the
// job itself always has for the single-scope case. The option switcher
// below (Cost and Pricing sections both) picks which option's numbers
// you're looking at/editing; the choice is kept in the URL (?costOption=)
// so it survives navigating between the Cost and Pricing sub-tabs.
//
// Alternates are priced the same way. Each one is its own estimate: its cost
// lines carry job_estimate_items.group_id, its margin, sales tax and price
// live on the estimate_groups row, and its action list is
// estimate_group_actions. The switcher lists them after the base scope or
// options, and the choice is kept in the URL (?costAlternate=).
export default function EstimateTab({ job, jobId, section, children }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isMulti = job.estimate_mode === 'multi';

  const [actions, setActions] = useState([]);
  const [items, setItems] = useState([]);
  const minimum = useContractMinimumSetting(job.project_type);
  const builder = useEstimateBuilderSettings();
  const [floorOn, setFloorOn] = useState(false); // sale price held at the contract minimum
  const [margin, setMargin] = useState(job.estimate_margin_percent != null ? String(job.estimate_margin_percent) : '');
  const [salesTax, setSalesTax] = useState(job.estimate_sales_tax_percent != null ? String(job.estimate_sales_tax_percent) : '');
  const [suggesting, setSuggesting] = useState(false);
  const [suggestError, setSuggestError] = useState('');
  const [priceBook, setPriceBook] = useState([]);
  const [newItem, setNewItem] = useState({ description: '', quantity: '1', unit_price: '' });
  const [priceMatches, setPriceMatches] = useState([]);
  const [newLabor, setNewLabor] = useState({ cost_type: 'subcontractor', trade: SERVICES_OFFERED[0], description: '', unit_price: '' });
  // Which trade's action list is showing in the sidebar. It follows the cost
  // line you are working on, so the list is in view while you price it.
  const [focusTrade, setFocusTrade] = useState(null);
  const [openActionRows, setOpenActionRows] = useState({}); // { [itemId]: true } rows with their trade's actions expanded
  const taxAutoTried = useRef('');
  const marginSaveTimer = useRef(null);
  const taxSaveTimer = useRef(null);
  const materialDescRef = useRef(null);
  const laborDescRef = useRef(null);
  const addingCost = useRef(false); // a second tap must not add the same cost twice

  // ─── Scope options (multi-option mode) ───────────────────────────────
  const [scopeOptions, setScopeOptions] = useState([]);
  const urlOptionId = searchParams.get('costOption');
  const [selectedOptionId, setSelectedOptionId] = useState(urlOptionId || null);

  // ─── Alternates (separate optional estimates) ──────────────────────────
  const [alternates, setAlternates] = useState([]);
  const [altsLoaded, setAltsLoaded] = useState(false);
  const urlAlternateId = searchParams.get('costAlternate');
  const [selectedAlternateId, setSelectedAlternateId] = useState(urlAlternateId || null);
  // Only counts once the alternates have loaded, so a stale id in the URL
  // never points the page at something that is gone.
  const selectedAlternate = alternates.find(a => a.id === selectedAlternateId) || null;
  const inAlt = !!selectedAlternate;
  const altId = inAlt ? selectedAlternate.id : null;
  // Which scope option's lines are in view (null for the base or an alternate).
  const optionScopeId = !inAlt && isMulti ? selectedOptionId : null;
  // Multi-option mode with nothing chosen yet: there is nothing to price.
  const needsOption = !inAlt && isMulti && !selectedOptionId;
  // Fields that tag a new cost line to what is in view. Only the alternate
  // case sends group_id, so the base keeps working before migration 178.
  const scopeFields = inAlt ? { group_id: altId } : { option_id: optionScopeId };
  const loadSeq = useRef(0);

  const loadScopeOptions = useCallback(async () => {
    if (!isMulti) { setScopeOptions([]); return; }
    const { data } = await supabase.from('estimate_scope_options').select('*').eq('job_id', jobId).order('sort_order');
    setScopeOptions(await attachCosts('scope_option', data || []));
  }, [jobId, isMulti]);

  useEffect(() => {
    loadScopeOptions();
    if (!isMulti) return;
    const channel = supabase.channel(`estimate-scope-options-costing-${jobId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estimate_scope_options', filter: `job_id=eq.${jobId}` }, loadScopeOptions)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [jobId, isMulti, loadScopeOptions]);

  const loadAlternates = useCallback(async () => {
    const { data } = await supabase.from('estimate_groups').select('*').eq('job_id', jobId).order('sort_order');
    setAlternates(await attachCosts('estimate_group', data || []));
    setAltsLoaded(true);
  }, [jobId]);

  useEffect(() => {
    loadAlternates();
    const channel = supabase.channel(`estimate-alternates-costing-${jobId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estimate_groups', filter: `job_id=eq.${jobId}` }, loadAlternates)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [jobId, loadAlternates]);

  // Drops a selection that no longer exists (an alternate that was deleted).
  useEffect(() => {
    if (altsLoaded && selectedAlternateId && !alternates.some(a => a.id === selectedAlternateId)) setSelectedAlternateId(null);
  }, [altsLoaded, alternates, selectedAlternateId]);

  // Keeps the selected option valid as options load/change; defaults to
  // the first one. Deliberately not re-running on every scopeOptions
  // refresh once a valid selection exists, so an in-progress pick isn't
  // second-guessed by a realtime update from something else.
  useEffect(() => {
    if (!isMulti) { setSelectedOptionId(null); return; }
    if (scopeOptions.length === 0) { setSelectedOptionId(null); return; }
    setSelectedOptionId(prev => {
      if (prev && scopeOptions.some(o => o.id === prev)) return prev;
      if (urlOptionId && scopeOptions.some(o => o.id === urlOptionId)) return urlOptionId;
      return scopeOptions[0].id;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMulti, scopeOptions]);

  const selectedOption = scopeOptions.find(o => o.id === selectedOptionId) || null;

  function selectOption(id) {
    setSelectedOptionId(id);
    setSelectedAlternateId(null);
    const params = new URLSearchParams(searchParams.toString());
    params.set('costOption', id);
    params.delete('costAlternate');
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function selectAlternate(id) {
    setSelectedAlternateId(id);
    const params = new URLSearchParams(searchParams.toString());
    if (id) params.set('costAlternate', id); else params.delete('costAlternate');
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  // The thing being priced: an alternate, a scope option, or the job itself.
  const targetLabel = inAlt ? selectedAlternate.label : (isMulti && selectedOption ? selectedOption.label : null);
  function costTarget() {
    if (inAlt) return { table: 'estimate_groups', id: altId };
    if (isMulti) return selectedOptionId ? { table: 'estimate_scope_options', id: selectedOptionId } : null;
    return { table: 'jobs', id: jobId };
  }

  // Margin/sales-tax fields track whichever target (the job, or the
  // selected option) is currently in view — reset only when the target
  // itself changes, not on every refetch, so typing isn't clobbered.
  useEffect(() => {
    const t = inAlt ? selectedAlternate : (isMulti ? selectedOption : job);
    setMargin(t?.estimate_margin_percent != null ? String(t.estimate_margin_percent) : '');
    setSalesTax(t?.estimate_sales_tax_percent != null ? String(t.estimate_sales_tax_percent) : '');
    setFloorOn(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMulti, selectedOptionId, altId]);

  // A fast switch between estimates can leave an older fetch finishing last,
  // so each load only applies if no newer one has started since.
  const loadActions = useCallback(async () => {
    const seq = ++loadSeq.current;
    if (inAlt) {
      const { data } = await supabase.from('estimate_group_actions').select('*').eq('job_id', jobId).eq('group_id', altId).order('trade');
      if (seq === loadSeq.current) setActions(data || []);
      return;
    }
    const { data } = await supabase.from('job_scope_actions').select('*').eq('job_id', jobId).order('trade');
    // Rows copied in from an included alternate are not part of what is being priced here.
    if (data && seq === loadSeq.current) setActions(data.filter(a => !a.merged_from_group_id));
  }, [jobId, inAlt, altId]);

  const loadItemsSeq = useRef(0);
  const shownTarget = useRef('');
  const loadItems = useCallback(async () => {
    const seq = ++loadItemsSeq.current;
    const target = `${jobId}:${altId || ''}:${optionScopeId || ''}`;
    if (shownTarget.current !== target) { shownTarget.current = target; setItems([]); }
    if (needsOption) { setItems([]); return; }
    let query = supabase.from('job_estimate_items').select('*').eq('job_id', jobId).order('created_at');
    if (inAlt) query = query.eq('group_id', altId);
    else query = optionScopeId ? query.eq('option_id', optionScopeId) : query.is('option_id', null);
    const { data, error: loadError } = await query;
    if (seq !== loadItemsSeq.current) return;
    if (loadError) {
      setItems([]);
      if (inAlt) setTradesError('Option pricing needs migration 178 run in Supabase first.');
      return;
    }
    // Cost lines that belong to an alternate, or were copied in from one on
    // submit, are not part of the base estimate or a scope option.
    if (data) setItems(inAlt ? data : data.filter(it => !it.group_id && !it.merged_from_group_id));
  }, [jobId, inAlt, altId, optionScopeId, needsOption]);

  useEffect(() => {
    loadActions();
    loadItems();
    supabase.from('material_prices').select('*').then(({ data }) => { if (data) setPriceBook(data); });
    const channel = supabase.channel(`estimate-${jobId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_estimate_items', filter: `job_id=eq.${jobId}` }, loadItems)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_scope_actions', filter: `job_id=eq.${jobId}` }, loadActions)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estimate_group_actions', filter: `job_id=eq.${jobId}` }, loadActions)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [jobId, loadActions, loadItems]);

  async function suggestMaterials() {
    setSuggesting(true);
    setSuggestError('');
    try {
      const res = await authedFetch('/api/suggest-materials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actions }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to suggest materials.');
      if (!data.materials || data.materials.length === 0) throw new Error('The AI returned no materials to add.');
      const { error: insertError } = await supabase.from('job_estimate_items').insert(data.materials.map(m => ({
        job_id: jobId,
        ...scopeFields,
        category: 'material',
        description: m.description,
        quantity: m.quantity,
        unit_label: m.unit_label,
        unit_price: 0,
        source: 'suggested',
        buffer_note: m.buffer_note,
      })));
      if (insertError) throw insertError;
      // Don't rely solely on the realtime subscription to pick this up —
      // same class of bug as elsewhere in this app where a table wasn't
      // reliably in the Supabase realtime publication. Refresh directly
      // so the new rows show up immediately regardless.
      await loadItems();
    } catch (err) {
      setSuggestError(err.message);
    } finally {
      setSuggesting(false);
    }
  }

  const [suggestingTrades, setSuggestingTrades] = useState(false);
  const [tradesError, setTradesError] = useState('');
  const [pushing, setPushing] = useState(false);
  const [pushedFlash, setPushedFlash] = useState('');

  // Not an AI dollar guess — just a structured starting point, one draft
  // row per distinct trade already in the action list, cost left at $0
  // for you to fill in. Subcontractor pricing depends on your actual
  // relationships, not something a model should ever invent.
  async function suggestTradesFromActions() {
    setSuggestingTrades(true);
    setTradesError('');
    try {
      const trades = [...new Set(actions.map(a => a.trade).filter(Boolean))];
      // Re-read what's already there directly from the database right
      // before inserting, rather than trusting React state — closes the
      // race where a second click (or a slow realtime update) sees a
      // stale list and re-adds a trade that was just added a moment ago.
      let existingQuery = supabase.from('job_estimate_items').select('*').eq('job_id', jobId).eq('category', 'labor');
      if (inAlt) existingQuery = existingQuery.eq('group_id', altId);
      else existingQuery = optionScopeId ? existingQuery.eq('option_id', optionScopeId) : existingQuery.is('option_id', null);
      const { data: currentRows } = await existingQuery;
      const currentLabor = inAlt ? currentRows : (currentRows || []).filter(it => !it.group_id && !it.merged_from_group_id);
      // Only subcontractor lines count: a Labor or Supervision line for
      // Framing does not mean Framing already has its subcontractor row.
      const existingTrades = new Set((currentLabor || []).filter(it => (it.cost_type || 'subcontractor') === 'subcontractor').map(it => it.unit_label));
      const toAdd = trades.filter(t => !existingTrades.has(t));
      if (toAdd.length === 0) return;
      const { error: insertError } = await supabase.from('job_estimate_items').insert(toAdd.map(trade => ({
        job_id: jobId,
        ...scopeFields,
        category: 'labor',
        cost_type: 'subcontractor',
        description: `${trade} subcontractor cost`,
        quantity: 1,
        unit_label: trade,
        unit_price: 0,
        source: 'suggested',
      })));
      if (insertError) throw insertError;
      // Same fix as suggestMaterials above — don't wait on the realtime
      // subscription to pick this up, refresh directly so the new rows
      // show immediately instead of needing a manual page reload.
      await loadItems();
    } catch (err) {
      setTradesError(err.message);
    } finally {
      setSuggestingTrades(false);
    }
  }

  const [rowStatus, setRowStatus] = useState({}); // { [itemId]: 'saved' | 'error' }
  const [chooserItemId, setChooserItemId] = useState(null);
  const [signedThumbs, setSignedThumbs] = useState({}); // { [itemId]: signed url for uploaded photos }

  function flashRowStatus(itemId, status, duration) {
    setRowStatus(prev => ({ ...prev, [itemId]: status }));
    setTimeout(() => {
      setRowStatus(prev => {
        if (prev[itemId] !== status) return prev; // a newer save/error already replaced this one
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
    }, duration);
  }

  function updateLocalItem(itemId, field, value) {
    setItems(prev => prev.map(it => it.id === itemId ? { ...it, [field]: value } : it));
  }

  async function persistItem(itemId, field, value) {
    const { error } = await supabase.from('job_estimate_items').update({ [field]: value }).eq('id', itemId);
    flashRowStatus(itemId, error ? 'error' : 'saved', error ? 4000 : 1400);
  }

  async function deleteItem(itemId) {
    const removed = items.find(it => it.id === itemId);
    setItems(prev => prev.filter(it => it.id !== itemId));
    const { error } = await supabase.from('job_estimate_items').delete().eq('id', itemId);
    if (error && removed) {
      // The delete didn't actually happen server-side — put it back
      // instead of leaving the person thinking it's gone.
      setItems(prev => [...prev, removed]);
      flashRowStatus(itemId, 'error', 4000);
    }
  }

  // job-photos is a private bucket — uploaded material photos need a
  // signed URL to display, same as MaterialSelectionWizard. Search-picked
  // photos (image_url) are already public, no signing needed.
  useEffect(() => {
    const needsSigning = items.filter(it => it.image_storage_path && !signedThumbs[it.id]);
    if (needsSigning.length === 0) return;
    (async () => {
      const entries = await Promise.all(needsSigning.map(async it => {
        const { data } = await supabase.storage.from('job-photos').createSignedUrl(it.image_storage_path, 3600);
        return [it.id, data?.signedUrl];
      }));
      const valid = Object.fromEntries(entries.filter(([, url]) => url));
      if (Object.keys(valid).length) setSignedThumbs(prev => ({ ...prev, ...valid }));
    })();
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveItemImage(itemId, patch) {
    updateLocalItem(itemId, 'image_url', patch.image_url);
    updateLocalItem(itemId, 'image_storage_path', patch.image_storage_path);
    updateLocalItem(itemId, 'image_source', patch.image_source);
    if (!patch.image_storage_path) setSignedThumbs(prev => { const next = { ...prev }; delete next[itemId]; return next; });
    const { error } = await supabase.from('job_estimate_items').update({
      image_url: patch.image_url,
      image_storage_path: patch.image_storage_path,
      image_source: patch.image_source,
    }).eq('id', itemId);
    flashRowStatus(itemId, error ? 'error' : 'saved', error ? 4000 : 1400);
    setChooserItemId(null);
  }

  function removeItemImage(itemId) {
    saveItemImage(itemId, { image_url: null, image_storage_path: null, image_source: null });
  }

  async function savePriceBook(item) {
    if (!item.description.trim() || !item.unit_price) return;
    // item_key ignores capitals and outside spaces (migration 190).
    const { error } = await supabase.from('material_prices').upsert({
      item_name: item.description.trim(),
      unit_label: item.unit_label,
      unit_price: item.unit_price,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'item_key' });
    flashRowStatus(item.id, error ? 'error' : 'saved', error ? 4000 : 1400);
    if (error) return;
    const { data } = await supabase.from('material_prices').select('*');
    if (data) setPriceBook(data);
  }

  function searchPriceBook(term) {
    setNewItem(prev => ({ ...prev, description: term }));
    if (!term.trim()) { setPriceMatches([]); return; }
    setPriceMatches(priceBook.filter(p => p.item_name.toLowerCase().includes(term.toLowerCase())).slice(0, 5));
  }

  function applyPriceMatch(p) {
    setNewItem(prev => ({ ...prev, description: p.item_name, unit_label: p.unit_label || '', unit_price: String(p.unit_price) }));
    setPriceMatches([]);
  }

  async function addManualItem(e) {
    e.preventDefault();
    if (!newItem.description.trim()) return;
    if (needsOption) return;
    const { data, error } = await supabase.from('job_estimate_items').insert({
      job_id: jobId,
      ...scopeFields,
      category: 'material',
      description: newItem.description.trim(),
      quantity: parseFloat(newItem.quantity) || 1,
      unit_price: parseFloat(newItem.unit_price) || 0,
      source: 'manual',
    }).select().single();
    if (!error && data) setItems(prev => [...prev, data]);
    setNewItem({ description: '', quantity: '1', unit_price: '' });
    materialDescRef.current?.focus();
  }

  async function addLaborItem(e) {
    e.preventDefault();
    if (needsOption || addingCost.current) return;
    addingCost.current = true;
    const isSupervision = newLabor.cost_type === 'supervision';
    const trade = isSupervision ? (newLabor.trade || '') : (newLabor.trade || SERVICES_OFFERED[0]);
    const fallbackDescription = isSupervision
      ? (trade ? `Supervision, ${trade}` : 'Supervision')
      : `${trade} ${costTypeLabel(newLabor.cost_type).toLowerCase()} cost`;
    const { data, error } = await supabase.from('job_estimate_items').insert({
      job_id: jobId,
      ...scopeFields,
      category: 'labor',
      cost_type: newLabor.cost_type,
      description: newLabor.description.trim() || fallbackDescription,
      quantity: 1,
      unit_label: trade,
      unit_price: parseFloat(newLabor.unit_price) || 0,
      source: 'manual',
    }).select().single();
    addingCost.current = false;
    if (error) {
      setTradesError(error.message.includes('cost_type') ? 'Cost types need migration 159 run in Supabase first.' : error.message);
    } else if (data) {
      setTradesError('');
      setItems(prev => [...prev, data]);
    }
    setNewLabor(prev => ({ cost_type: prev.cost_type, trade: prev.trade, description: '', unit_price: '' }));
    laborDescRef.current?.focus();
  }

  function saveMargin(value) {
    setMargin(value);
    setFloorOn(false);
    clearTimeout(marginSaveTimer.current);
    marginSaveTimer.current = setTimeout(async () => {
      const t = costTarget();
      if (!t) return;
      // Awaited on purpose: a Supabase query only goes out once it is awaited.
      await supabase.from(t.table).update({ estimate_margin_percent: value ? parseFloat(value) : null }).eq('id', t.id);
    }, 500);
  }

  const [taxLookup, setTaxLookup] = useState({ busy: false, note: '' });
  async function lookupSalesTax() {
    const zip = String(job.project_zip || '').trim().slice(0, 5);
    if (!/^\d{5}$/.test(zip)) { setTaxLookup({ busy: false, note: 'Add a ZIP code to the project address first.' }); return; }
    setTaxLookup({ busy: true, note: '' });
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/sales-tax?zip=${zip}`, { headers: { Authorization: `Bearer ${session?.access_token || ''}` } });
      const body = await res.json();
      if (body.error === 'not_configured') { setTaxLookup({ busy: false, note: 'Automatic lookup is not set up. Enter the rate by hand.' }); return; }
      if (!res.ok || body.error) { setTaxLookup({ busy: false, note: body.error || 'Lookup failed.' }); return; }
      saveSalesTax(String(body.percent));
      setTaxLookup({ busy: false, note: `${body.percent}% for ZIP ${zip}. Confirm before sending.` });
    } catch {
      setTaxLookup({ busy: false, note: 'Lookup failed.' });
    }
  }

  function saveSalesTax(value) {
    setSalesTax(value);
    clearTimeout(taxSaveTimer.current);
    taxSaveTimer.current = setTimeout(async () => {
      const t = costTarget();
      if (!t) return;
      await supabase.from(t.table).update({ estimate_sales_tax_percent: value ? parseFloat(value) : null }).eq('id', t.id);
    }, 500);
  }

  const { materialItems, laborItems, materialSubtotal, laborSubtotal, costByType } = costSummary(items);
  const typesWithCost = COST_TYPES.filter(t => costByType[t.value] > 0);
  // Shared with the one screen estimate, so both always show the same price.
  const priced = targetPrice(items, { marginPercent: margin, taxPercent: salesTax, ...builder.defaults });
  const salesTaxDollars = priced.salesTax;
  const subtotal = priced.cost;
  // Rounded to the cent inside targetPrice. The raw division almost always
  // repeats, and that raw value once ended up saved as the contract price.
  const computedSale = priced.sale;
  // "Set to minimum" holds the sale price at the contract minimum. It also counts as on when
  // the job's saved contract price already sits at the minimum, so it survives a reload.
  const savedAtMinimum = !inAlt && !isMulti && minimum > 0 && Math.abs((Number(job.contract_price) || 0) - minimum) < 0.005;
  const atFloor = minimum > 0 && (floorOn || savedAtMinimum);
  const underMinimum = minimum > 0 && computedSale < minimum;
  const salePrice = atFloor ? Math.max(computedSale, minimum) : computedSale;
  const salePriceNow = salePrice;
  const marginDollars = salePrice - subtotal;
  const effectiveMarginPct = salePrice > 0 ? ((salePrice - subtotal) / salePrice) * 100 : 0;

  async function setPriceToMinimum() {
    setFloorOn(true);
    await pushToContractPrice(minimum);
  }

  async function pushToContractPrice(priceOverride) {
    const salePrice = typeof priceOverride === 'number' ? priceOverride : salePriceNow;
    setPushing(true);
    if (inAlt) {
      await supabase.from('estimate_groups').update({ price: salePrice, projected_cost: subtotal }).eq('id', altId);
    } else if (isMulti) {
      if (selectedOptionId) {
        await supabase.from('estimate_scope_options').update({ price: salePrice, projected_cost: subtotal }).eq('id', selectedOptionId);
      }
    } else {
      await Promise.all([
        supabase.from('job_financials').update({ contract_price: salePrice }).eq('job_id', jobId),
        supabase.from('jobs').update({ projected_cost: subtotal }).eq('id', jobId),
      ]);
    }
    setPushing(false);
    setPushedFlash(inAlt || isMulti ? `Saved as ${targetLabel || 'this estimate'}’s price.` : 'Saved as this job’s Contract Price.');
    setTimeout(() => setPushedFlash(''), 6000);
  }

  const showSwitcher = isMulti || alternates.length > 0;
  const optionSwitcher = showSwitcher && (
    <div className="section-actions" style={{ marginTop: 0, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
      <span style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>{isMulti ? 'Pricing which Choice:' : 'Pricing which estimate:'}</span>
      {isMulti ? scopeOptions.map(o => (
        <button key={o.id} className={`btn btn-sm ${!inAlt && selectedOptionId === o.id ? 'btn-primary' : ''}`} onClick={() => selectOption(o.id)}>
          {o.label}
        </button>
      )) : (
        <button className={`btn btn-sm ${!inAlt ? 'btn-primary' : ''}`} onClick={() => selectAlternate(null)}>Base scope</button>
      )}
      {alternates.length > 0 && (
        <>
          <span style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginLeft: 8 }}>Options:</span>
          {alternates.map(a => (
            <button key={a.id} className={`btn btn-sm ${altId === a.id ? 'btn-primary' : ''}`} onClick={() => selectAlternate(a.id)}>
              {a.label}
            </button>
          ))}
        </>
      )}
    </div>
  );

  if (section === 'cost') {
    if (!inAlt && isMulti && scopeOptions.length === 0) {
      return (
        <div className="estimate-grid-wide">
          <div className="estimate-main">
            {optionSwitcher}
            <div className="card">
              <h3>Cost Build-Up</h3>
              <div className="empty-state">No Choices yet. Add two or more on the Scope page, then come back here to price each one.</div>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="estimate-grid-wide">
        <div className="estimate-main">
          {optionSwitcher}
          <div className="card">
            <h3>Materials{targetLabel ? ` — ${targetLabel}` : ''}</h3>

            <div className="section-actions" style={{ marginTop: 0, justifyContent: 'flex-end' }}>
              <button className="btn btn-sm" onClick={suggestMaterials} disabled={suggesting || actions.length === 0}>
                {suggesting ? 'Suggesting…' : 'Suggest materials from action list'}
              </button>
            </div>
            {suggestError && <div style={{ fontSize: 12, color: '#a13f3f', marginTop: 6 }}>{suggestError}</div>}

            <div className="estimate-table" style={{ marginTop: 16 }}>
              <div className="estimate-row estimate-header-row">
                <div>Description</div>
                <div>Qty</div>
                <div>Unit Price</div>
                <div>Total</div>
                <div></div>
              </div>
              {materialItems.map(it => (
                <div key={it.id} className={`estimate-row ${rowStatus[it.id] === 'saved' ? 'row-flash-saved' : rowStatus[it.id] === 'error' ? 'row-flash-error' : ''}`}>
                  <div>
                    <input
                      value={it.description}
                      onChange={e => updateLocalItem(it.id, 'description', e.target.value)}
                      onBlur={e => persistItem(it.id, 'description', e.target.value)}
                    />
                    {it.source === 'suggested' && <span className="estimate-tag">Suggested</span>}
                    {it.buffer_note && <div className="estimate-buffer-note">{it.buffer_note}</div>}
                    {rowStatus[it.id] === 'error' && <div style={{ fontSize: 11, color: '#a13f3f', marginTop: 3 }}>Couldn't save — try again</div>}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                      {(it.image_url || signedThumbs[it.id]) ? (
                        <>
                          <img src={it.image_url || signedThumbs[it.id]} alt="" style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--line)' }} />
                          <button type="button" className="btn btn-sm" onClick={() => setChooserItemId(it.id)}>Change photo</button>
                          <button type="button" className="btn btn-sm" onClick={() => removeItemImage(it.id)}>Remove</button>
                        </>
                      ) : (
                        <button type="button" className="btn btn-sm" onClick={() => setChooserItemId(it.id)}>+ Add photo</button>
                      )}
                    </div>
                  </div>
                  <div>
                    <input
                      type="number" step="any"
                      value={it.quantity}
                      onChange={e => updateLocalItem(it.id, 'quantity', e.target.value)}
                      onBlur={e => persistItem(it.id, 'quantity', parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div>
                    <input
                      type="number" step="0.01"
                      value={it.unit_price}
                      onChange={e => updateLocalItem(it.id, 'unit_price', e.target.value)}
                      onBlur={e => persistItem(it.id, 'unit_price', parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div className="estimate-line-total">{fmtMoney(lineTotal(it))}</div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button className="btn btn-sm" title="Save price to your price book" onClick={() => savePriceBook(it)}>Save</button>
                    <button className="btn btn-sm btn-danger" onClick={() => deleteItem(it.id)}>×</button>
                  </div>
                </div>
              ))}
              {materialItems.length === 0 && <div className="empty-state" style={{ padding: '14px 0' }}>No materials yet.</div>}
            </div>

            {chooserItemId && (
              <MaterialImageChooser
                jobId={jobId}
                itemId={chooserItemId}
                onClose={() => setChooserItemId(null)}
                onSelected={patch => saveItemImage(chooserItemId, patch)}
              />
            )}

            <form onSubmit={addManualItem} style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6, padding: 14, marginTop: 16, position: 'relative' }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-soft)', marginBottom: 8 }}>+ Add material</div>
              <div className="estimate-add-grid">
                <input ref={materialDescRef} placeholder="Description (e.g. 2x4x8 stud)" value={newItem.description} onChange={e => searchPriceBook(e.target.value)} required />
                <input type="number" step="any" placeholder="Qty" value={newItem.quantity} onChange={e => setNewItem(prev => ({ ...prev, quantity: e.target.value }))} />
                <input type="number" step="0.01" placeholder="Unit price" value={newItem.unit_price} onChange={e => setNewItem(prev => ({ ...prev, unit_price: e.target.value }))} />
                <button className="btn btn-primary btn-sm" type="submit">Add</button>
              </div>
              {priceMatches.length > 0 && (
                <div style={{ position: 'absolute', background: 'var(--card-bg)', border: '1px solid var(--line)', borderRadius: 6, marginTop: 2, zIndex: 5, width: 280 }}>
                  {priceMatches.map(p => (
                    <div key={p.id} style={{ padding: '7px 10px', fontSize: 12.5, cursor: 'pointer', borderBottom: '1px solid var(--line)' }} onClick={() => applyPriceMatch(p)}>
                      {p.item_name} — {fmtMoney(p.unit_price)}
                    </div>
                  ))}
                </div>
              )}
            </form>
          </div>

          <div className="card">
            <h3>Costs{targetLabel ? ` - ${targetLabel}` : ''}</h3>
            <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginTop: 2 }}>
              Subcontractors, your own labor, and supervision. Each line has a type. The action list for the trade you are working on stays in view on the right.
            </div>

            <div className="section-actions" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
              <button className="btn btn-sm" onClick={suggestTradesFromActions} disabled={suggestingTrades || actions.length === 0}>
                {suggestingTrades ? 'Adding…' : 'Add a row per trade from action list'}
              </button>
            </div>
            {tradesError && <div style={{ fontSize: 12, color: '#a13f3f', marginTop: 6 }}>{tradesError}</div>}

            <div className="estimate-table" style={{ marginTop: 16 }}>
              <div className="estimate-row estimate-header-row estimate-row-costs">
                <div>Description</div>
                <div>Type</div>
                <div>Trade</div>
                <div>Cost</div>
                <div>Total</div>
                <div></div>
              </div>
              {laborItems.map(it => {
                const type = it.cost_type || 'subcontractor';
                const tradeActions = it.unit_label ? actions.filter(a => (a.trade || 'Other') === it.unit_label) : [];
                return (
                  <div
                    key={it.id}
                    className={`estimate-row estimate-row-costs ${rowStatus[it.id] === 'saved' ? 'row-flash-saved' : rowStatus[it.id] === 'error' ? 'row-flash-error' : ''}`}
                    onFocus={() => setFocusTrade(it.unit_label || 'All')}
                  >
                    <div>
                      <input
                        value={it.description}
                        onChange={e => updateLocalItem(it.id, 'description', e.target.value)}
                        onBlur={e => persistItem(it.id, 'description', e.target.value)}
                      />
                      {it.source === 'suggested' && <span className="estimate-tag">Suggested</span>}
                      {rowStatus[it.id] === 'error' && <div style={{ fontSize: 11, color: '#a13f3f', marginTop: 3 }}>Couldn't save, try again</div>}
                      {it.unit_label && (
                        <>
                          <button type="button" className="estimate-actions-toggle" onClick={() => setOpenActionRows(prev => ({ ...prev, [it.id]: !prev[it.id] }))}>
                            {openActionRows[it.id] ? 'Hide' : 'Show'} {tradeActions.length} {tradeActions.length === 1 ? 'action' : 'actions'} for {it.unit_label}
                          </button>
                          {openActionRows[it.id] && (
                            <div className="estimate-actions-list">
                              {tradeActions.length === 0 && <div style={{ color: 'var(--ink-soft)' }}>No actions listed for {it.unit_label} yet.</div>}
                              {tradeActions.map(a => (
                                <div key={a.id} style={{ marginBottom: 3 }}>
                                  <b>{a.quantity}{a.unit_label ? ` ${a.unit_label}` : ''}</b> {a.description}
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    <div>
                      <select
                        value={type}
                        onChange={e => { updateLocalItem(it.id, 'cost_type', e.target.value); persistItem(it.id, 'cost_type', e.target.value); }}
                      >
                        {COST_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <select
                        value={it.unit_label || ''}
                        onChange={e => { updateLocalItem(it.id, 'unit_label', e.target.value); persistItem(it.id, 'unit_label', e.target.value); setFocusTrade(e.target.value || 'All'); }}
                      >
                        {type === 'supervision' && <option value="">All trades</option>}
                        {SERVICES_OFFERED.map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div>
                      <input
                        type="number" step="0.01"
                        value={it.unit_price}
                        onChange={e => updateLocalItem(it.id, 'unit_price', e.target.value)}
                        onBlur={e => persistItem(it.id, 'unit_price', parseFloat(e.target.value) || 0)}
                      />
                    </div>
                    <div className="estimate-line-total">{fmtMoney(lineTotal(it))}</div>
                    <div>
                      <button className="btn btn-sm btn-danger" onClick={() => deleteItem(it.id)}>×</button>
                    </div>
                  </div>
                );
              })}
              {laborItems.length === 0 && <div className="empty-state" style={{ padding: '14px 0' }}>No costs yet.</div>}
            </div>

            <form onSubmit={addLaborItem} style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6, padding: 14, marginTop: 16 }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-soft)', marginBottom: 8 }}>+ Add cost</div>
              <div className="estimate-add-grid estimate-add-grid-costs">
                <input ref={laborDescRef} placeholder="Description (optional)" value={newLabor.description} onChange={e => setNewLabor(prev => ({ ...prev, description: e.target.value }))} />
                <select value={newLabor.cost_type} onChange={e => setNewLabor(prev => ({ ...prev, cost_type: e.target.value, trade: e.target.value === 'supervision' ? '' : (prev.trade || SERVICES_OFFERED[0]) }))}>
                  {COST_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <select
                  value={newLabor.trade}
                  onChange={e => { setNewLabor(prev => ({ ...prev, trade: e.target.value })); setFocusTrade(e.target.value || 'All'); }}
                >
                  {newLabor.cost_type === 'supervision' && <option value="">All trades</option>}
                  {SERVICES_OFFERED.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
                <input type="number" step="0.01" placeholder="Cost" value={newLabor.unit_price} onChange={e => setNewLabor(prev => ({ ...prev, unit_price: e.target.value }))} />
                <button className="btn btn-primary btn-sm" type="submit">Add</button>
              </div>
            </form>
          </div>
        </div>

        <div className="estimate-sidebar">
          <TradeBreakdownCard jobId={jobId} groupId={altId} title={inAlt ? 'Trade Breakdown for this Option' : undefined} trade={focusTrade || 'All'} onTradeChange={setFocusTrade} />
        </div>
      </div>
    );
  }

  // section === 'pricing'
  if (!inAlt && isMulti && scopeOptions.length === 0) {
    return (
      <div className="estimate-grid">
        <div className="estimate-main">{optionSwitcher}{children}</div>
        <div className="estimate-sidebar">
          <div className="card">
            <h3>Margin &amp; Sale Price</h3>
            <div className="empty-state">No Choices yet. Add two or more on the Scope page first.</div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="estimate-grid">
      <div className="estimate-main">
        {optionSwitcher}
        {children}
      </div>

      <div className="estimate-sidebar">
        <div className="card">
          <h3>Margin &amp; Sale Price{targetLabel ? ` — ${targetLabel}` : ''}</h3>
          <table className="estimate-margin-table">
            <tbody>
              <tr><td>Materials</td><td>{fmtMoney(materialSubtotal)}</td></tr>
              <tr>
                <td>Sales Tax</td>
                <td>
                  <div className="estimate-margin-inline">
                    <span className="estimate-margin-pct">
                      <input type="number" step="0.001" min="0" value={salesTax} onChange={e => saveSalesTax(e.target.value)} placeholder="8.6" />%
                    </span>
                    <span>{fmtMoney(salesTaxDollars)}</span>
                  </div>
                  <div className="estimate-tax-note">
                    <button type="button" className="estimate-actions-toggle" onClick={lookupSalesTax} disabled={taxLookup.busy}>
                      {taxLookup.busy ? 'Looking up…' : 'Look up by project ZIP'}
                    </button>
                    {taxLookup.note && <span> {taxLookup.note}</span>}
                  </div>
                </td>
              </tr>
              <tr><td>Costs</td><td>{fmtMoney(laborSubtotal)}</td></tr>
              {typesWithCost.length > 1 && typesWithCost.map(t => (
                <tr key={t.value}>
                  <td style={{ paddingLeft: 14, fontSize: 12, color: 'var(--ink-soft)' }}>{t.label}</td>
                  <td style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{fmtMoney(costByType[t.value])}</td>
                </tr>
              ))}
              <tr className="estimate-margin-total-row"><td>Total Cost</td><td>{fmtMoney(subtotal)}</td></tr>
              <tr>
                <td>Margin</td>
                <td>
                  <div className="estimate-margin-inline">
                    <span className="estimate-margin-pct">
                      <input type="number" step="0.1" min="0" max="99" value={margin} onChange={e => saveMargin(e.target.value)} placeholder="25" />%
                    </span>
                    <span>{fmtMoney(marginDollars)}</span>
                  </div>
                </td>
              </tr>
              <tr className="estimate-margin-total-row"><td>Final Sale Price</td><td style={{ fontSize: 16 }}>{fmtMoney(salePrice)}</td></tr>
            </tbody>
          </table>
          {minimum > 0 && underMinimum && !atFloor && (
            <div style={{ fontSize: 12.5, margin: '10px 0 0', padding: '10px 12px', borderRadius: 6, border: '1px solid #c0524f', background: 'rgba(192, 82, 79, 0.14)', color: 'var(--ink)' }}>
              This is under the {job.project_type === 'commercial' ? 'commercial' : 'residential'} contract minimum of {fmtMoney(minimum)}.
              <div style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-sm" onClick={setPriceToMinimum} disabled={pushing || needsOption}>
                  {pushing ? 'Saving…' : `Set contract value to minimum (${fmtMoney(minimum)})`}
                </button>
              </div>
            </div>
          )}
          {minimum > 0 && underMinimum && atFloor && (
            <div style={{ fontSize: 12, marginTop: 10, color: 'var(--ink-soft)' }}>
              Held at the contract minimum of {fmtMoney(minimum)} (effective margin {effectiveMarginPct.toFixed(1)}%). Raise the margin or costs to price above it.
            </div>
          )}
          {priced.mixed && (
            <div style={{ fontSize: 12, marginTop: 10, color: 'var(--ink-soft)' }}>
              Some lines have their own margin, so the price reflects those too.
            </div>
          )}
          <div className="section-actions">
            <button className="btn btn-primary btn-sm" onClick={() => pushToContractPrice()} disabled={pushing || subtotal === 0 || needsOption}>
              {pushing ? 'Saving…' : inAlt || isMulti ? `Save as ${targetLabel || 'option'}'s price` : 'Save'}
            </button>
          </div>
          {pushedFlash && <div style={{ fontSize: 12, color: '#3a6b45', marginTop: 8 }}>{pushedFlash}</div>}
        </div>
      </div>
    </div>
  );
}
