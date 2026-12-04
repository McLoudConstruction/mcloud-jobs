// Works out what applying a job type kit, or copying another job's estimate,
// should add to a job. Pure planning: nothing here talks to the database.
// Rules: never remove or overwrite work already typed, except where the staff
// member chose to replace it.
import { appendLines, freshLines, newLineId } from './scopeItems.js';
import { fillTokens, splitGroups } from './estimateModel.js';
import { normalizeTerms } from './paymentTerms.js';

export const KIT_CATEGORIES = [
  { key: 'kitchen', label: 'Kitchen', match: /kitchen/i },
  { key: 'aging_in_place_bath', label: 'Aging in place bath', match: /aging|age in place|senior/i },
  { key: 'tub_to_shower', label: 'Tub to shower', match: /tub|shower/i },
  { key: 'bath', label: 'Bath', match: /bath/i },
  { key: 'basement', label: 'Basement', match: /basement/i },
  { key: 'accessibility', label: 'Accessibility', match: /access|grab bar|ramp|ada/i },
  { key: 'unit_turn', label: 'Unit turn', match: /turn|make ready|apartment|unit/i },
  { key: 'commercial_ti', label: 'Commercial tenant finish', match: /tenant|office|retail|finish.?out|buildout|build.?out|commercial/i },
];

export const categoryLabel = key => KIT_CATEGORIES.find(c => c.key === key)?.label || key;

export function suggestCategory(job) {
  const text = `${job?.job_type || ''} ${job?.project_title || ''} ${job?.description || ''}`;
  const hit = KIT_CATEGORIES.find(c => c.match.test(job?.job_type || '')) || KIT_CATEGORIES.find(c => c.match.test(text));
  if (hit) return hit.key;
  return job?.project_type === 'commercial' ? 'commercial_ti' : null;
}

const hasText = items => (items || []).some(i => String(i?.text || '').trim());
const termKey = t => String(t?.text || '').trim().toLowerCase();

function mergeTerms(existing, additions) {
  const seen = new Set((existing || []).map(termKey));
  const extra = (additions || []).filter(t => termKey(t) && !seen.has(termKey(t)));
  return extra.length ? [...(existing || []), ...extra] : null;
}

const itemToLine = row => ({
  text: row.text, detail: row.detail, note: row.note,
  change_type: row.change_type, swatch_label: row.swatch_label,
});

// current: { job, choices, groups }
export function planKit({ kit, items, current, makeId = newLineId }) {
  const { job } = current;
  const plan = { jobPatch: {}, newChoices: [], newGroups: [], recommendIndex: null, skipped: [] };
  const choices = current.choices || [];
  const { options, generalConditions } = splitGroups(current.groups);
  let sortOrder = (current.groups || []).reduce((m, g) => Math.max(m, Number(g.sort_order) || 0), -1);

  const baseLines = (items || []).slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)).map(itemToLine);
  const choicePack = kit?.choice_pack || [];
  if (job.estimate_mode === 'scopes') return planKitScope({ kit, baseLines, current, makeId, sortOrder, generalConditions, plan });

  if (baseLines.length && job.estimate_mode !== 'multi') {
    const have = new Set((job.scope_items || []).map(termKey));
    const additions = freshLines(baseLines, makeId).filter(l => !have.has(termKey(l)));
    if (additions.length) plan.jobPatch.scope_items = appendLines(job.scope_items, additions, makeId);
  }

  if (choicePack.length) {
    if (choices.length || (job.estimate_mode !== 'multi' && hasText(job.scope_items))) {
      plan.skipped.push(choices.length
        ? 'This estimate already has Choices, so the kit Choices were not added.'
        : 'This estimate already has a scope, so the kit Choices were not added. Clear the scope and apply the kit again to use them.');
    } else {
      plan.newChoices = choicePack.map((c, i) => ({
        label: c.label, description: c.description || null, duration_days: c.duration_days ?? null,
        sort_order: i, scope_items: freshLines(c.scope_items, makeId),
      }));
      const rec = choicePack.findIndex(c => c.recommended);
      plan.recommendIndex = rec >= 0 ? rec : 0;
      plan.jobPatch.estimate_mode = 'multi';
    }
  }

  const haveLabels = new Set(options.map(o => o.label.trim().toLowerCase()));
  for (const o of kit?.option_pack || []) {
    if (haveLabels.has(String(o.label).trim().toLowerCase())) continue;
    plan.newGroups.push({
      kind: 'alternate', label: o.label, description: o.description || null,
      duration_days: o.duration_days ?? null, sort_order: ++sortOrder,
      scope_items: freshLines(o.scope_items, makeId),
    });
  }
  if (kit?.general_conditions && !generalConditions) {
    plan.newGroups.push({
      kind: 'alternate', is_general_conditions: true,
      label: kit.general_conditions.label || 'General conditions',
      description: kit.general_conditions.description || null,
      sort_order: ++sortOrder, scope_items: freshLines(kit.general_conditions.scope_items, makeId),
    });
  }

  const standardTerms = mergeTerms(job.additional_terms, kit?.terms);
  if (standardTerms) plan.jobPatch.additional_terms = standardTerms;
  if (!(job.estimate_timeline || []).length && kit?.timeline?.length) plan.jobPatch.estimate_timeline = kit.timeline;
  if (!normalizeTerms(job.payment_terms)) {
    const terms = normalizeTerms(kit?.payment_terms);
    if (terms) plan.jobPatch.payment_terms = terms;
  }
  if (!String(job.recommendation_note || '').trim() && kit?.recommendation_snippet && (plan.newChoices.length || choices.length)) {
    plan.jobPatch.recommendation_note = fillTokens(kit.recommendation_snippet, job);
  }
  return plan;
}

// On an estimate with several scopes a kit arrives as one more scope: its
// Choices are the ways of doing it, its Options are that scope's add-ons.
function planKitScope({ kit, baseLines, current, makeId, sortOrder, generalConditions, plan }) {
  const { job } = current;
  const name = String(kit?.label || '').trim() || 'New scope';
  if ((current.scopes || []).some(s => termKey({ text: s.label }) === termKey({ text: name }))) {
    plan.skipped.push(`This estimate already has a ${name} scope, so it was not added again.`);
  } else {
    const pack = kit?.choice_pack || [];
    const ways = pack.length
      ? pack.map(c => ({ label: c.label, description: c.description || null, duration_days: c.duration_days ?? null, scope_items: freshLines(c.scope_items, makeId), included: false }))
      : [{ label: name, description: null, duration_days: null, scope_items: freshLines(baseLines, makeId), included: false }];
    const addons = (kit?.option_pack || []).map(o => ({ label: o.label, description: o.description || null, duration_days: o.duration_days ?? null, scope_items: freshLines(o.scope_items, makeId) }));
    const sort = (current.scopes || []).reduce((m, s) => Math.max(m, Number(s.sort_order) || 0), -1) + 1;
    plan.newScope = {
      label: name, sort_order: sort, fromChoices: pack.length > 0,
      rows: [...ways.map(w => ({ ...w, role: 'choice' })), ...addons.map(a => ({ ...a, role: 'addon' }))]
        .map(({ included, ...r }) => ({ ...r, kind: 'alternate', sort_order: ++sortOrder })),
    };
  }
  if (kit?.general_conditions && !generalConditions) {
    plan.newGroups.push({
      kind: 'alternate', is_general_conditions: true,
      label: kit.general_conditions.label || 'General conditions',
      description: kit.general_conditions.description || null,
      sort_order: 999, scope_items: freshLines(kit.general_conditions.scope_items, makeId),
    });
  }
  const standardTerms = mergeTerms(job.additional_terms, kit?.terms);
  if (standardTerms) plan.jobPatch.additional_terms = standardTerms;
  if (!(job.estimate_timeline || []).length && kit?.timeline?.length) plan.jobPatch.estimate_timeline = kit.timeline;
  if (!normalizeTerms(job.payment_terms)) {
    const terms = normalizeTerms(kit?.payment_terms);
    if (terms) plan.jobPatch.payment_terms = terms;
  }
  return plan;
}

// Fields copied from another job. Customer, address, signatures, invoices,
// dates and anything already sent never come across.
const COPY_JOB_FIELDS = ['project_title', 'recommendation_note', 'payment_terms', 'estimate_valid_days', 'estimate_timeline', 'additional_terms', 'estimate_mode'];
const COPY_LINE_FIELDS = ['needs_price', 'margin_percent', 'book_margin_percent', 'qty_source', 'price_book_item_id', 'category', 'cost_type', 'description', 'quantity', 'unit_label', 'unit_price', 'source', 'buffer_note', 'image_url', 'image_source'];
const COPY_ACTION_FIELDS = ['description', 'trade', 'unit_label', 'quantity', 'area'];

const pick = (row, keys) => Object.fromEntries(keys.filter(k => row[k] !== undefined).map(k => [k, row[k]]));

// A job's scope as it stood before any customer picks were folded into it.
function sourceScope(job) {
  return job.estimate_groups_submitted_at && job.estimate_base_scope_items ? job.estimate_base_scope_items : job.scope_items || [];
}

// source: { job, choices, groups, costLines, actions, groupActions, contractPrice }
// Lines keep their ids (ids only need to be unique within one job).
export function planDuplicate({ source, target, makeId = newLineId }) {
  const sJob = source.job;
  const jobPatch = pick(sJob, COPY_JOB_FIELDS);
  jobPatch.scope_items = appendLines([], sourceScope(sJob).map(l => ({ ...l, group_id: undefined })), makeId);
  // A recommendation written for one person should not greet another.
  if (jobPatch.recommendation_note) {
    const from = String(sJob.customer_contact || sJob.customer_name || '').trim().split(/\s+/)[0];
    const to = String(target.job.customer_contact || target.job.customer_name || '').trim().split(/\s+/)[0];
    if (from && to) jobPatch.recommendation_note = jobPatch.recommendation_note.split(from).join(to);
  }
  const copyLines = items => appendLines([], (items || []).map(l => ({ ...l })), makeId);
  const choices = (source.choices || []).map(c => ({
    sourceId: c.id, label: c.label, description: c.description ?? null, price: c.price ?? null,
    duration_days: c.duration_days ?? null, sort_order: c.sort_order || 0,
    estimate_margin_percent: c.estimate_margin_percent ?? null,
    estimate_sales_tax_percent: c.estimate_sales_tax_percent ?? null,
    projected_cost: c.projected_cost ?? null, scope_items: copyLines(c.scope_items),
  }));
  const scopes = (source.scopes || []).map(s => ({ sourceId: s.id, label: s.label, description: s.description ?? null, sort_order: s.sort_order || 0 }));
  const groups = (source.groups || []).map(g => ({
    ...(g.scope_id ? { sourceScopeId: g.scope_id } : {}), ...(g.role ? { role: g.role } : {}),
    sourceId: g.id, kind: 'alternate', label: g.label, description: g.description ?? null, price: g.price ?? null,
    duration_days: g.duration_days ?? null, sort_order: g.sort_order || 0,
    is_general_conditions: !!g.is_general_conditions,
    default_included: !!g.default_included, included: !!g.default_included,
    estimate_margin_percent: g.estimate_margin_percent ?? null,
    estimate_sales_tax_percent: g.estimate_sales_tax_percent ?? null,
    projected_cost: g.projected_cost ?? null, scope_items: copyLines(g.scope_items),
  }));
  // Rows copied into the base when a customer submitted belong to an Option.
  const own = row => !row.merged_from_group_id;
  const costLines = (source.costLines || []).filter(own).map(r => ({
    ...pick(r, COPY_LINE_FIELDS), sourceOptionId: r.option_id || null, sourceGroupId: r.group_id || null,
  }));
  const actions = (source.actions || []).filter(own).map(r => pick(r, COPY_ACTION_FIELDS));
  const groupActions = (source.groupActions || []).map(r => ({ ...pick(r, COPY_ACTION_FIELDS), sourceGroupId: r.group_id }));
  const baseContract = sJob.estimate_groups_submitted_at && sJob.estimate_base_price != null ? sJob.estimate_base_price : source.contractPrice;
  return {
    jobPatch, choices, scopes, groups, costLines, actions, groupActions,
    bundles: (source.bundles || []).map(b => ({ label: b.label, kind: b.kind, value: b.value, sort_order: b.sort_order || 0, sourceScopeIds: b.scope_ids || [], sourceChoiceIds: b.choice_ids || [] })),
    recommendedSourceId: sJob.recommended_scope_option_id || null,
    contractPrice: baseContract ?? null,
    jobCosts: pick(sJob, ['estimate_margin_percent', 'estimate_sales_tax_percent', 'projected_cost']),
  };
}

// A job can only receive a copy while its estimate is still open and empty.
export function duplicateBlocker({ job, choices, groups }) {
  if (job.estimate_groups_submitted_at) return 'The customer has already submitted this estimate.';
  if (job.contract_finalized_at || job.contract_signatures?.owner?.signature) return 'This project has a signed contract.';
  if (hasText(job.scope_items) || (choices || []).length || (groups || []).length) {
    return 'This estimate already has scope. Remove it first, so nothing is overwritten.';
  }
  return null;
}
