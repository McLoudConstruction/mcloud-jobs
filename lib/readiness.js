// "Is this estimate ready to send?" Only truly missing things block. The rest
// are mentioned and can be ignored.
import { sortedChoices, splitGroups, basePrice, gcByChoice } from './estimateModel.js';
import { effectiveTerms } from './paymentTerms.js';
import { unfinishedBundles } from './estimateBundles.js';

const filled = v => String(v ?? '').trim() !== '';
const hasLines = items => (items || []).some(i => filled(i?.text));
const priced = v => Number(v) > 0;

export function checkReadiness({ job, bundles, choices, groups, contractPrice, settings, taggedPhotos = 0, preparer, unpricedCosts = 0, gcOpen = 0 }) {
  const block = [];
  const mention = [];
  const picks = sortedChoices(job, choices);
  const { options, generalConditions } = splitGroups(groups);

  if (!filled(job?.customer_name)) block.push({ key: 'customer', text: 'Add the customer name.' });
  if (!filled(job?.project_address)) block.push({ key: 'address', text: 'Add the project address.' });

  const anyScope = picks.length
    ? picks.some(c => hasLines(c.scope_items))
    : hasLines(job?.scope_items) || options.some(o => hasLines(o.scope_items));
  if (!anyScope) block.push({ key: 'scope', text: 'Add at least one scope line.' });

  if (picks.length) {
    const unpriced = picks.filter(c => !priced(c.price));
    if (unpriced.length) block.push({ key: 'price', text: `Price ${unpriced.map(c => c.label).join(', ')} on the Cost tab.` });
    const empty = picks.filter(c => !hasLines(c.scope_items));
    if (anyScope && empty.length) block.push({ key: 'choice_scope', text: `Add scope lines to ${empty.map(c => c.label).join(', ')}.` });
  } else if (!priced(basePrice(job, contractPrice)) && !options.some(o => priced(o.price))) {
    block.push({ key: 'price', text: 'Save a price on the Cost or Pricing tab.' });
  }
  const unpricedOptions = options.filter(o => !priced(o.price));
  if (unpricedOptions.length) block.push({ key: 'option_price', text: `Price ${unpricedOptions.map(o => o.label).join(', ')}.` });

  if (job?.estimate_mode === 'scopes') {
    if (!options.some(o => o.role === 'choice')) block.push({ key: 'scope', text: 'Add at least one scope.' });
    const empty = options.filter(o => o.role === 'choice' && !hasLines(o.scope_items));
    if (anyScope && empty.length) block.push({ key: 'choice_scope', text: `Add scope lines to ${empty.map(o => o.label).join(', ')}.` });
  }

  const loose = job?.estimate_mode === 'scopes' ? unfinishedBundles(bundles) : [];
  if (loose.length) block.push({ key: 'bundle', text: `Finish or delete ${loose.map(b => b.label || 'the new bundle').join(', ')}: it needs two scopes and an amount.` });

  if (!effectiveTerms(job, settings).terms) block.push({ key: 'terms', text: 'Set the payment terms.' });

  if (picks.length) {
    if (!picks.some(c => c.id === job?.recommended_scope_option_id)) block.push({ key: 'recommended', text: 'Mark one Choice as Recommended.' });
    if (!filled(job?.recommendation_note)) block.push({ key: 'recommendation', text: 'Add a sentence on why you recommend it.' });
  }

  if (unpricedCosts > 0) block.push({ key: 'unpriced_costs', text: `${unpricedCosts} cost line${unpricedCosts === 1 ? ' still needs' : 's still need'} a cost.` });

  const byChoice = picks.length > 0 && gcByChoice(picks);
  if (gcOpen > 0) block.push({ key: 'general_conditions_price', text: 'General conditions still need a cost.' });
  else if (byChoice) {
    const missing = picks.filter(c => !priced(c.gc_price));
    if (!generalConditions) block.push({ key: 'general_conditions', text: 'Add the general conditions line.' });
    else if (missing.length) block.push({ key: 'general_conditions_price', text: `Set general conditions for ${missing.map(c => c.label).join(', ')}.` });
  } else if (generalConditions?.gc_config) {
    // The percentage prices itself on whatever gets picked.
  } else if (options.length) {
    if (!generalConditions) block.push({ key: 'general_conditions', text: 'Add the general conditions line.' });
    else if (!priced(generalConditions.price)) block.push({ key: 'general_conditions_price', text: 'Price the general conditions line.' });
  } else if (generalConditions && !priced(generalConditions.price)) {
    block.push({ key: 'general_conditions_price', text: 'Price the general conditions line, or delete it.' });
  } else if (!generalConditions) {
    mention.push({ key: 'general_conditions', text: 'No general conditions line on this estimate.' });
  }

  if (!taggedPhotos) mention.push({ key: 'photos', text: 'No before photos tagged to a scope line.' });
  if (!preparer?.photo_storage_path) mention.push({ key: 'staff_photo', text: 'The estimator has no profile photo.' });
  if (!(job?.estimate_timeline || []).length) mention.push({ key: 'timeline', text: 'The timeline is empty.' });
  if (!filled(settings?.company_phone) || !filled(settings?.company_email)) mention.push({ key: 'letterhead', text: 'Office phone or email is missing in Settings.' });

  return { ready: block.length === 0, block, mention };
}
