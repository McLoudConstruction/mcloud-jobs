'use client';
// Database side of applying a job type kit, copying a past estimate, and
// saving an estimate as a kit. The decisions are made in lib/kits.js.
import { supabase } from './supabaseClient';
import { planKit, planDuplicate, duplicateBlocker } from './kits.js';
import { attachCost, attachCosts } from './costFields';
import { withLineIds } from './scopeItems.js';
import { splitGroups, sortedChoices } from './estimateModel.js';

const must = ({ data, error }) => { if (error) throw error; return data; };

export function migrationHint(err) {
  const text = err?.message || String(err);
  return /project_title|recommend|payment_terms|estimate_valid|estimate_timeline|is_general_conditions|duration_days|choice_pack|option_pack|is_starter|estimate_snippets|prepared_by|change_type|swatch_label/.test(text)
    && /column|relation|schema cache|does not exist/i.test(text)
    ? 'Run migrations 183 to 186 in the Supabase SQL editor first.' : text;
}

async function loadEstimate(jobId) {
  const [job, choices, groups, financials] = await Promise.all([
    supabase.from('jobs').select('*').eq('id', jobId).single().then(must),
    supabase.from('estimate_scope_options').select('*').eq('job_id', jobId).order('sort_order').then(must),
    supabase.from('estimate_groups').select('*').eq('job_id', jobId).order('sort_order').then(must),
    supabase.from('job_financials').select('contract_price').eq('job_id', jobId).maybeSingle().then(must),
  ]);
  return { job, choices, groups, contractPrice: financials?.contract_price ?? null };
}

export async function applyKit(jobId, kit) {
  const current = await loadEstimate(jobId);
  if (current.job.estimate_groups_submitted_at) throw new Error('The customer has already submitted this estimate.');
  const items = must(await supabase.from('assembly_template_items').select('*').eq('template_id', kit.id).order('sort_order'));
  const plan = planKit({ kit, items, current });
  const patch = { ...plan.jobPatch };

  // One at a time: a bulk insert sends missing keys as null.
  for (let i = 0; i < plan.newChoices.length; i++) {
    const row = must(await supabase.from('estimate_scope_options').insert({ ...plan.newChoices[i], job_id: jobId }).select('id').single());
    if (i === plan.recommendIndex) patch.recommended_scope_option_id = row.id;
  }
  for (const group of plan.newGroups) {
    must(await supabase.from('estimate_groups').insert({ ...group, job_id: jobId }));
  }
  if (Object.keys(patch).length) must(await supabase.from('jobs').update(patch).eq('id', jobId));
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
  for (const { sourceId, ...row } of plan.groups) {
    groupIds[sourceId] = must(await supabase.from('estimate_groups').insert({ ...defined(row), job_id: targetJobId }).select('id').single()).id;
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

  const patch = { ...defined(plan.jobPatch), ...defined(plan.jobCosts) };
  if (plan.recommendedSourceId && choiceIds[plan.recommendedSourceId]) patch.recommended_scope_option_id = choiceIds[plan.recommendedSourceId];
  must(await supabase.from('jobs').update(patch).eq('id', targetJobId));
  if (plan.contractPrice != null) must(await supabase.from('job_financials').update({ contract_price: plan.contractPrice }).eq('job_id', targetJobId));
}

// Saves this estimate's scope, Choices, Options, terms, timeline and payment
// terms as a reusable kit. No prices are saved.
export async function saveAsKit(jobId, { label, category }) {
  const { job, choices, groups } = await loadEstimate(jobId);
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
  return kit;
}
