'use client';
// Adds a walkthrough's picks and notes to the estimate. The price follows the
// new costs only when the estimate screen would have updated it too.
import { supabase } from './supabaseClient';
import { addCostLines, persist } from './estimateBuilderData';
import { builderTargets, itemsFor, scopeFields, SOURCE_TABLE } from './estimateBuilder';
import { targetPrice, priceFollows, priceToSave } from './estimatePrice';
import { COMPANY_MARGIN_PERCENT } from './redesign/pricing';
import { minimumFor } from './contractMinimum';
import { withLineIds } from './scopeItems';

const price = (data, target, items) => targetPrice(items, {
  marginPercent: target.row.estimate_margin_percent,
  taxPercent: target.row.estimate_sales_tax_percent,
  companyMarginPercent: data.settings.default_margin_percent ?? COMPANY_MARGIN_PERCENT,
  companyTaxPercent: data.settings.default_material_tax_percent ?? 0,
});

// onAdded runs as soon as the lines are saved, so a later failure cannot add
// them twice.
export async function addToEstimate({ data, targetKey, lines, scope, onAdded }) {
  const target = builderTargets({ job: data.job, choices: data.choices, groups: data.groups, contractPrice: data.contractPrice }).find(t => t.key === targetKey);
  if (!target) throw new Error('That part of the estimate is no longer there.');
  const before = itemsFor(target, data.items);
  const minimum = target.kind === 'base' ? minimumFor(data.settings, data.job.project_type) : 0;
  const sent = !!data.job.proposal_sent_at;
  const follows = !sent && priceFollows({ saved: target.price, calculated: price(data, target, before).sale, minimum });

  const added = lines.length ? await addCostLines(data.job.id, scopeFields(target), lines) : [];
  if (added.length) onAdded?.();
  const calc = price(data, target, [...before, ...added]);
  const cost = { projected_cost: Math.round(calc.cost * 100) / 100 };
  const newPrice = follows && calc.sale > 0 ? priceToSave({ saved: target.price, calculated: calc.sale, minimum }) : null;
  const rowPatch = scope.length ? { scope_items: [...(target.row.scope_items || []), ...withLineIds(scope)] } : {};
  if (added.length) {
    Object.assign(rowPatch, cost);
    if (newPrice !== null && target.kind !== 'base') rowPatch.price = newPrice;
  }
  if (Object.keys(rowPatch).length) await persist(`${SOURCE_TABLE[target.kind]}|${target.id}`, rowPatch);
  if (added.length && newPrice !== null && target.kind === 'base') await persist(`job_financials|${target.id}`, { contract_price: newPrice });
  if (data.job.stage === 'new') {
    const { error } = await supabase.from('jobs').update({ stage: 'inspected' }).eq('id', data.job.id);
    if (error) throw error;
  }
  return { added: added.length, scope: scope.length, price: newPrice, priceHeld: added.length > 0 && newPrice === null };
}
