// Reads and writes for the one screen estimate. Everything is saved to the same
// places the older screens use.
import { supabase } from './supabaseClient';
import { attachCost, attachCosts } from './costFields';
import { readAppSettings } from './appSettings';
import { withLineIds, linesForSave } from './scopeItems';
import { nameKey } from './priceBook';

const must = ({ data, error }) => { if (error) throw error; return data; };

export async function allRows(query) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const data = must(await query().range(from, from + 999));
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

export async function loadBuilder(jobId) {
  const [job, financials, choices, groups, items, settings, book, gc, gcRules, gcItems, scopes, bundles] = await Promise.all([
    supabase.from('jobs').select('*').eq('id', jobId).single().then(must),
    supabase.from('job_financials').select('contract_price').eq('job_id', jobId).maybeSingle().then(must),
    supabase.from('estimate_scope_options').select('*').eq('job_id', jobId).order('sort_order').then(must),
    supabase.from('estimate_groups').select('*').eq('job_id', jobId).order('sort_order').then(must),
    allRows(() => supabase.from('job_estimate_items').select('*').eq('job_id', jobId).order('created_at').order('id')),
    readAppSettings(supabase),
    // The screen still works without the price book.
    allRows(() => supabase.from('price_book_items').select('*').eq('active', true).order('name_key').order('id')).catch(() => []),
    // null until migration 207 has been run.
    supabase.from('estimate_gc').select('*').eq('job_id', jobId).then(({ data, error }) => (error ? null : data)),
    supabase.from('gc_rules').select('*').order('sort_order').then(({ data, error }) => (error ? [] : data)),
    // null until migration 220 has been run.
    supabase.from('gc_items').select('*').order('sort_order').then(({ data, error }) => (error ? null : data)),
    // null until migration 222 has been run.
    supabase.from('estimate_scopes').select('*').eq('job_id', jobId).order('sort_order').then(({ data, error }) => (error ? null : data)),
    // null until migration 223 has been run.
    supabase.from('estimate_bundles').select('*').eq('job_id', jobId).order('sort_order').order('created_at').then(({ data, error }) => (error ? null : data)),
  ]);
  const withIds = row => ({ ...row, scope_items: withLineIds(row.scope_items) });
  return {
    job: withIds(await attachCost('job', job)),
    contractPrice: financials?.contract_price ?? null,
    choices: (await attachCosts('scope_option', choices || [])).map(withIds),
    groups: (await attachCosts('estimate_group', groups || [])).map(withIds),
    items,
    settings: settings.data || {},
    book,
    gc,
    gcRules,
    gcItems,
    scopes,
    bundles,
  };
}

const NUMERIC = ['quantity', 'unit_price'];
const asNumber = v => Number(String(v ?? '').replace(/[$,\s]/g, '')) || 0;

// Autosave keys are "table|id".
export async function persist(key, patch) {
  const [table, id] = key.split('|');
  const clean = { ...patch };
  if (clean.scope_items) clean.scope_items = linesForSave(clean.scope_items);
  if (table === 'job_estimate_items') {
    for (const f of NUMERIC) if (f in clean) clean[f] = asNumber(clean[f]);
    if (clean.description !== undefined) clean.description = String(clean.description);
  }
  const column = table === 'job_financials' ? 'job_id' : 'id';
  const data = must(await supabase.from(table).update(clean).eq(column, id).select(column));
  if (!data?.length) throw new Error('Not saved. The record is gone or you do not have access.');
}

export async function addCostLines(jobId, fields, lines) {
  // Every row in one request needs the same columns.
  const keys = [...new Set(lines.flatMap(l => Object.keys(l)))];
  const rows = lines.map(l => ({
    ...Object.fromEntries(keys.map(k => [k, l[k] ?? null])),
    ...(keys.includes('cost_type') ? { cost_type: l.cost_type || 'subcontractor' } : {}),
    ...fields, job_id: jobId,
  }));
  return must(await supabase.from('job_estimate_items').insert(rows).select());
}

export async function deleteCostLine(id) {
  must(await supabase.from('job_estimate_items').delete().eq('id', id));
}

export function bookMatch(book, item) {
  const type = item.category === 'labor' ? item.cost_type || 'subcontractor' : 'material';
  const name = nameKey(item.description);
  return book.find(b => b.cost_type === type && nameKey(b.name) === name) || null;
}

export async function saveToPriceBook(item) {
  const type = item.category === 'labor' ? item.cost_type || 'subcontractor' : 'material';
  const name = String(item.description || '').trim();
  const cost = Number(item.unit_price);
  if (!name || !(cost > 0)) return 'Give the line a name and a cost first.';
  const row = { name, cost_type: type, unit_cost: cost, active: true };
  if (type === 'material' && item.unit_label) row.unit = item.unit_label;
  if (type !== 'material' && item.unit_label) row.trade = item.unit_label;
  if (item.margin_percent !== null && item.margin_percent !== undefined) row.margin_percent = item.margin_percent;
  const { error } = await supabase.from('price_book_items').upsert(row, { onConflict: 'cost_type,name_key' });
  return error ? `Not saved: ${error.message}` : 'Saved to the price book.';
}

export async function createChoice(jobId, row) {
  return must(await supabase.from('estimate_scope_options').insert({ scope_items: [], ...row, job_id: jobId }).select().single());
}

export async function createGroup(jobId, row) {
  return must(await supabase.from('estimate_groups').insert({ kind: 'alternate', scope_items: [], ...row, job_id: jobId }).select().single());
}

// A new scope, with its one way of doing it.
export async function createScope(jobId, label, sortOrder) {
  const scope = must(await supabase.from('estimate_scopes').insert({ job_id: jobId, label, sort_order: sortOrder }).select().single());
  const row = await createGroup(jobId, { label, sort_order: sortOrder * 100, scope_id: scope.id, role: 'choice' });
  return { scope, row };
}

export async function createBundle(jobId, row) {
  return must(await supabase.from('estimate_bundles').insert({ ...row, job_id: jobId }).select().single());
}

export async function startScopes(jobId, firstLabel) {
  must(await supabase.rpc('start_estimate_scopes', { target_job_id: jobId, first_label: firstLabel }));
}

export async function stopScopes(jobId) {
  must(await supabase.rpc('stop_estimate_scopes', { target_job_id: jobId }));
}

// The first Choice: today's scope and costs become Choice A.
export async function startChoices(jobId, { job, items, price }) {
  const existing = must(await supabase.from('estimate_scope_options').select('id').eq('job_id', jobId));
  if (!existing.length) {
    const first = await createChoice(jobId, {
      label: 'Choice A', sort_order: 0, scope_items: linesForSave(job.scope_items), price: price ?? null,
      estimate_margin_percent: job.estimate_margin_percent ?? null,
      estimate_sales_tax_percent: job.estimate_sales_tax_percent ?? null,
      projected_cost: job.projected_cost ?? null,
    });
    const ids = items.filter(i => !i.option_id && !i.group_id && !i.merged_from_group_id).map(i => i.id);
    if (ids.length) must(await supabase.from('job_estimate_items').update({ option_id: first.id }).in('id', ids));
    await createChoice(jobId, { label: 'Choice B', sort_order: 1 });
  }
  must(await supabase.from('jobs').update({ estimate_mode: 'multi' }).eq('id', jobId));
}

export async function copyChoice(jobId, source, items, label, sortOrder) {
  const choice = await createChoice(jobId, {
    label, sort_order: sortOrder, description: source.description ?? null,
    scope_items: withLineIds((source.scope_items || []).map(({ id, ...l }) => l)).filter(l => l.text.trim()),
    price: source.price ?? null, duration_days: source.duration_days ?? null,
    estimate_margin_percent: source.estimate_margin_percent ?? null,
    estimate_sales_tax_percent: source.estimate_sales_tax_percent ?? null,
    projected_cost: source.projected_cost ?? null,
  });
  const { data: saved } = await supabase.from('estimate_gc').select('*').eq('job_id', jobId).eq('choice_id', source.id).maybeSingle();
  if (saved) await saveGc(jobId, choice.id, saved);
  if (items.length) {
    // Uploaded photos stay with the original line. Web pictures come across.
    await addCostLines(jobId, { option_id: choice.id, group_id: null }, items.map(({ id, created_at, job_id, option_id, group_id, merged_from_group_id, image_storage_path, ...l }) => (
      { ...l, quantity: asNumber(l.quantity), unit_price: asNumber(l.unit_price), ...(image_storage_path ? { image_source: null } : {}) }
    )));
  }
  return choice;
}

export async function removeRecord(table, id) {
  must(await supabase.from(table).delete().eq('id', id));
}

// General conditions from the checklist. choiceId null means one charge for the
// whole estimate.
export async function saveGc(jobId, choiceId, row) {
  must(await supabase.rpc('save_estimate_gc', {
    target_job_id: jobId, target_choice_id: choiceId, work_days_in: row.work_days, lines_in: row.lines,
    cost_in: row.cost, price_in: row.price, description_in: row.description, scope_items_in: row.scope_items,
  }));
}

export async function saveGcPercent(jobId, { percent, minimum, margin, lines }) {
  must(await supabase.rpc('save_estimate_gc_percent', {
    target_job_id: jobId, percent_in: percent, minimum_in: minimum, margin_in: margin, lines_in: lines,
  }));
}

export async function clearGc(jobId) {
  must(await supabase.rpc('clear_estimate_gc', { target_job_id: jobId }));
}

// A blank rate learns the first cost typed for it. A rate already set stays.
export async function learnRate(key, rate) {
  must(await supabase.from('gc_rules').update({ rate }).eq('key', key).is('rate', null));
}
