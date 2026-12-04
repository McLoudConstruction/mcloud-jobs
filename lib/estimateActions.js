'use client';
// Database side of applying a job type kit, copying a past estimate, and
// saving an estimate as a kit. The decisions are made in lib/kits.js.
import { supabase } from './supabaseClient';
import { planKit, planDuplicate, duplicateBlocker } from './kits.js';
import { attachCost, attachCosts } from './costFields';
import { withLineIds } from './scopeItems.js';
import { splitGroups, sortedChoices } from './estimateModel.js';
import { planKitCosts, missingSizes, kitPrice } from './kitCosts.js';
import { addCostLines, allRows, saveGc, saveGcPercent } from './estimateBuilderData.js';
import { readAppSettings } from './appSettings.js';
import { COMPANY_MARGIN_PERCENT } from './redesign/pricing.js';

const must = ({ data, error }) => { if (error) throw error; return data; };

export function migrationHint(err) {
  const text = err?.message || String(err);
  return /project_title|recommend|payment_terms|estimate_valid|estimate_timeline|is_general_conditions|duration_days|choice_pack|option_pack|is_starter|estimate_snippets|prepared_by|change_type|swatch_label/.test(text)
    && /column|relation|schema cache|does not exist/i.test(text)
    ? 'Run migrations 183 to 186 in the Supabase SQL editor first.' : text;
}

async function loadEstimate(jobId) {
  const [job, choices, groups, financials, scopes, bundles] = await Promise.all([
    supabase.from('jobs').select('*').eq('id', jobId).single().then(must),
    supabase.from('estimate_scope_options').select('*').eq('job_id', jobId).order('sort_order').then(must),
    supabase.from('estimate_groups').select('*').eq('job_id', jobId).order('sort_order').then(must),
    supabase.from('job_financials').select('contract_price').eq('job_id', jobId).maybeSingle().then(must),
    // Empty before migration 222.
    supabase.from('estimate_scopes').select('*').eq('job_id', jobId).order('sort_order').then(({ data }) => data || []),
    supabase.from('estimate_bundles').select('*').eq('job_id', jobId).order('sort_order').then(({ data }) => data || []),
  ]);
  return { job, choices, groups, scopes, bundles, contractPrice: financials?.contract_price ?? null };
}

// The cost lines a kit carries. Empty before migration 207.
export async function loadKitCosts(kitId) {
  const { data, error } = await supabase.from('kit_cost_lines').select('*').eq('template_id', kitId).order('sort_order');
  return error ? [] : data || [];
}

// Adds the kit's costs to the parts this apply created, and prices each part
// that has every cost. A part with a blank cost stays unpriced.
async function applyKitCosts(jobId, kitLines, sizes, targets) {
  const [book, settings] = await Promise.all([
    allRows(() => supabase.from('price_book_items').select('*').order('id')),
    readAppSettings(supabase),
  ]);
  const defaults = {
    companyMarginPercent: settings.data?.default_margin_percent ?? COMPANY_MARGIN_PERCENT,
    companyTaxPercent: settings.data?.default_material_tax_percent ?? 0,
  };
  let waiting = 0;
  for (const { target, lines } of planKitCosts({ kitLines, book, sizes, targets })) {
    // Inside a scope every part is an estimate_groups row, whatever it is in the kit.
    const inGroups = target.table === 'estimate_groups' || target.kind === 'option';
    await addCostLines(jobId, {
      option_id: !inGroups && target.kind === 'choice' ? target.id : null,
      group_id: inGroups ? target.id : null,
    }, lines);
    const result = kitPrice(lines, defaults);
    waiting += result.waiting;
    if (target.kind === 'base' && !inGroups) {
      must(await supabase.from('jobs').update({ projected_cost: result.cost }).eq('id', jobId));
      if (result.price !== null) must(await supabase.from('job_financials').update({ contract_price: result.price }).eq('job_id', jobId));
    } else {
      const table = inGroups ? 'estimate_groups' : 'estimate_scope_options';
      must(await supabase.from(table).update({ projected_cost: result.cost, ...(result.price !== null ? { price: result.price } : {}) }).eq('id', target.id));
    }
  }
  return waiting;
}

export async function applyKit(jobId, kit, sizes = {}) {
  const current = await loadEstimate(jobId);
  if (current.job.estimate_groups_submitted_at) throw new Error('The customer has already submitted this estimate.');
  const items = must(await supabase.from('assembly_template_items').select('*').eq('template_id', kit.id).order('sort_order'));
  const plan = planKit({ kit, items, current });
  const kitLines = await loadKitCosts(kit.id);
  if (missingSizes(kitLines, sizes).length) throw new Error('Enter the room and shower sizes first.');
  const targets = [];
  const hadBaseCosts = kitLines.length
    ? must(await supabase.from('job_estimate_items').select('id').eq('job_id', jobId).is('option_id', null).is('group_id', null).limit(1)).length > 0
    : false;
  const patch = { ...plan.jobPatch };

  // One at a time: a bulk insert sends missing keys as null.
  for (let i = 0; i < plan.newChoices.length; i++) {
    const row = must(await supabase.from('estimate_scope_options').insert({ ...plan.newChoices[i], job_id: jobId }).select('id').single());
    if (i === plan.recommendIndex) patch.recommended_scope_option_id = row.id;
    targets.push({ kind: 'choice', id: row.id, label: plan.newChoices[i].label });
  }
  if (plan.newScope) {
    const { rows, fromChoices, ...scope } = plan.newScope;
    const made = must(await supabase.from('estimate_scopes').insert({ ...scope, job_id: jobId }).select('id').single());
    let way = 0;
    for (const row of rows) {
      const saved = must(await supabase.from('estimate_groups').insert({ ...row, scope_id: made.id, job_id: jobId }).select('id').single());
      if (row.role !== 'choice') targets.push({ kind: 'option', id: saved.id, label: row.label });
      else if (fromChoices) targets.push({ kind: 'choice', id: saved.id, label: row.label, table: 'estimate_groups' });
      else if (!way++) targets.push({ kind: 'base', id: saved.id, label: '', table: 'estimate_groups' });
    }
  }
  for (const group of plan.newGroups) {
    const row = must(await supabase.from('estimate_groups').insert({ ...group, job_id: jobId }).select('id').single());
    if (!group.is_general_conditions) targets.push({ kind: 'option', id: row.id, label: group.label });
  }
  if (Object.keys(patch).length) must(await supabase.from('jobs').update(patch).eq('id', jobId));
  if (kitLines.length) {
    if (!plan.newChoices.length && !['multi', 'scopes'].includes(current.job.estimate_mode) && !hadBaseCosts) targets.push({ kind: 'base', id: jobId, label: '' });
    plan.waiting = await applyKitCosts(jobId, kitLines, sizes, targets);
  }
  return plan;
}

export async function duplicateEstimate(sourceJobId, targetJobId) {
  const [source, target] = await Promise.all([loadEstimate(sourceJobId), loadEstimate(targetJobId)]);
  const blocker = duplicateBlocker(target);
  if (blocker) throw new Error(blocker);

  const [costLines, actions, groupActions, media] = await Promise.all([
    supabase.from('job_estimate_items').select('*').eq('job_id', sourceJobId).then(must),
    supabase.from('job_scope_actions').select('*').eq('job_id', sourceJobId).then(must),
    supabase.from('estimate_group_actions').select('*').eq('job_id', sourceJobId).then(({ data }) => data || []),
    supabase.from('estimate_line_media').select('*').eq('job_id', sourceJobId).then(({ data }) => data || []),
  ]);
  const plan = planDuplicate({
    source: {
      job: await attachCost('job', source.job),
      choices: await attachCosts('scope_option', source.choices),
      scopes: source.scopes,
      bundles: source.bundles,
      groups: await attachCosts('estimate_group', source.groups),
      costLines, actions, groupActions, contractPrice: source.contractPrice,
    },
    target,
  });

  const defined = row => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined && v !== null));
  const choiceIds = {};
  const groupIds = {};
  for (const { sourceId, ...row } of plan.choices) {
    choiceIds[sourceId] = must(await supabase.from('estimate_scope_options').insert({ ...defined(row), job_id: targetJobId }).select('id').single()).id;
  }
  const scopeIds = {};
  for (const { sourceId, ...row } of plan.scopes) {
    scopeIds[sourceId] = must(await supabase.from('estimate_scopes').insert({ ...defined(row), job_id: targetJobId }).select('id').single()).id;
  }
  for (const { sourceId, sourceScopeId, ...row } of plan.groups) {
    const placed = sourceScopeId ? { scope_id: scopeIds[sourceScopeId] } : {};
    groupIds[sourceId] = must(await supabase.from('estimate_groups').insert({ ...defined(row), ...placed, job_id: targetJobId }).select('id').single()).id;
  }
  for (const { sourceScopeIds, sourceChoiceIds, ...row } of plan.bundles) {
    must(await supabase.from('estimate_bundles').insert({
      ...defined(row), job_id: targetJobId,
      scope_ids: sourceScopeIds.map(id => scopeIds[id]).filter(Boolean),
      choice_ids: sourceChoiceIds.map(id => groupIds[id]).filter(Boolean),
    }));
  }
  const lines = plan.costLines.map(({ sourceOptionId, sourceGroupId, ...row }) => ({
    ...row, job_id: targetJobId,
    option_id: sourceOptionId ? choiceIds[sourceOptionId] || null : null,
    group_id: sourceGroupId ? groupIds[sourceGroupId] || null : null,
  }));
  if (lines.length) must(await supabase.from('job_estimate_items').insert(lines));
  if (plan.actions.length) must(await supabase.from('job_scope_actions').insert(plan.actions.map(a => ({ ...a, job_id: targetJobId }))));
  const optionActions = plan.groupActions.filter(a => groupIds[a.sourceGroupId])
    .map(({ sourceGroupId, ...a }) => ({ ...a, job_id: targetJobId, group_id: groupIds[sourceGroupId] }));
  if (optionActions.length) must(await supabase.from('estimate_group_actions').insert(optionActions));

  // Swatches that are web pictures come across. Photos of the other home never do.
  const swatches = media.filter(m => !m.photo_id && m.image_url).map(m => ({
    job_id: targetJobId, source_kind: m.source_kind,
    source_id: m.source_kind === 'job' ? targetJobId : (m.source_kind === 'option' ? choiceIds[m.source_id] : groupIds[m.source_id]),
    line_id: m.line_id, image_url: m.image_url, kind: m.kind, caption: m.caption, sort_order: m.sort_order,
  })).filter(m => m.source_id);
  if (swatches.length) must(await supabase.from('estimate_line_media').insert(swatches));

  // General conditions saved by Choice follow their Choice across.
  const { data: savedGc } = await supabase.from('estimate_gc').select('*').eq('job_id', sourceJobId);
  for (const row of savedGc || []) {
    if (row.method === 'percent') {
      const from = must(await supabase.from('estimate_groups').select('id, gc_config').eq('job_id', sourceJobId).eq('is_general_conditions', true).maybeSingle());
      if (!from?.gc_config) continue;
      const [cost] = must(await supabase.from('estimate_costs').select('estimate_margin_percent').eq('record_type', 'estimate_group').eq('record_id', from.id)) || [];
      await saveGcPercent(targetJobId, {
        percent: from.gc_config.percent, minimum: from.gc_config.minimum,
        margin: cost?.estimate_margin_percent ?? COMPANY_MARGIN_PERCENT, lines: row.lines,
      });
      continue;
    }
    if (row.choice_id && !choiceIds[row.choice_id]) continue;
    await saveGc(targetJobId, row.choice_id ? choiceIds[row.choice_id] : null, row);
  }

  const patch = { ...defined(plan.jobPatch), ...defined(plan.jobCosts) };
  if (plan.recommendedSourceId && choiceIds[plan.recommendedSourceId]) patch.recommended_scope_option_id = choiceIds[plan.recommendedSourceId];
  must(await supabase.from('jobs').update(patch).eq('id', targetJobId));
  if (plan.contractPrice != null) must(await supabase.from('job_financials').update({ contract_price: plan.contractPrice }).eq('job_id', targetJobId));
}

// Cost lines that came from the price book travel with the kit. No amounts are
// saved: the kit reads the price book each time. Quiet before migration 207.
async function saveKitCosts(kitId, jobId, picks, options) {
  const { error } = await supabase.from('kit_cost_lines').select('id').limit(1);
  if (error) return;
  const items = must(await supabase.from('job_estimate_items').select('*').eq('job_id', jobId)
    .not('price_book_item_id', 'is', null).is('merged_from_group_id', null).order('created_at'));
  const rows = items.flatMap((i, n) => {
    const choice = picks.find(c => c.id === i.option_id);
    const option = options.find(o => o.id === i.group_id);
    if ((i.option_id && !choice) || (i.group_id && !option)) return [];
    if (!i.option_id && !i.group_id && picks.length) return [];
    return [{
      template_id: kitId, price_book_item_id: i.price_book_item_id, sort_order: n,
      part_kind: choice ? 'choice' : option ? 'option' : 'base', part_label: choice?.label || option?.label || null,
      quantity: Number(i.quantity) || 0, qty_basis: 'fixed',
    }];
  });
  if (rows.length) must(await supabase.from('kit_cost_lines').insert(rows));
}

// Saves this estimate's scope, Choices, Options, terms, timeline and payment
// terms as a reusable kit. No prices are saved.
export async function saveAsKit(jobId, { label, category }) {
  const { job, choices, groups } = await loadEstimate(jobId);
  if (job.estimate_mode === 'scopes') throw new Error('Job kits cannot be saved from an estimate with multiple scopes yet.');
  const strip = items => withLineIds(items).map(({ id, group_id, amount, ...rest }) => rest);
  const picks = sortedChoices(job, choices);
  const { options, generalConditions } = splitGroups(groups);
  const baseScope = job.estimate_groups_submitted_at && job.estimate_base_scope_items ? job.estimate_base_scope_items : job.scope_items;
  const kit = must(await supabase.from('assembly_templates').insert({
    label, category, tier: null,
    terms: job.additional_terms?.length ? job.additional_terms : null,
    timeline: job.estimate_timeline?.length ? job.estimate_timeline : null,
    payment_terms: job.payment_terms?.kind ? job.payment_terms : null,
    recommendation_snippet: picks.length ? job.recommendation_note || null : null,
    general_conditions: generalConditions ? { label: generalConditions.label, description: generalConditions.description, scope_items: strip(generalConditions.scope_items) } : null,
    choice_pack: picks.length ? picks.map(c => ({ label: c.label, description: c.description, duration_days: c.duration_days, recommended: c.id === job.recommended_scope_option_id, scope_items: strip(c.scope_items) })) : null,
    option_pack: options.length ? options.map(o => ({ label: o.label, description: o.description, duration_days: o.duration_days, scope_items: strip(o.scope_items) })) : null,
  }).select().single());
  if (!picks.length) {
    const rows = strip(baseScope).filter(l => l.text.trim()).map((l, i) => ({
      template_id: kit.id, sort_order: i, text: l.text, detail: l.detail || null, note: l.note || null,
      change_type: l.change_type || null, swatch_label: l.swatch_label || null,
    }));
    if (rows.length) must(await supabase.from('assembly_template_items').insert(rows));
  }
  await saveKitCosts(kit.id, jobId, picks, options);
  return kit;
}
