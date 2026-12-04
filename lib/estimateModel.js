// One place for estimate names and totals, shared by the staff builder, the
// customer estimate, the PDF and the tests.
//
//   Stored as                      Customers read
//   estimate_scope_options         Choices  (pick exactly one)
//   estimate_groups                Options  (any combination)
//   estimate_groups general row    General conditions (charged once, or by
//                                  Choice when each Choice has gc_price)
import { effectiveTerms, depositAmount, paymentSchedule, DEFAULT_VALID_DAYS } from './paymentTerms.js';
import { greetName } from './names.js';
import { percentPrice } from './gcPercent.js';
import { isScopes, hasScopePick, keepable } from './estimateScopes.js';
import { appliedBundles } from './estimateBundles.js';

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const cents = v => Math.round(v * 100) / 100;

export const TYPE_LABELS = {
  single: 'Single scope',
  choices: 'Choices',
  options: 'Options',
  base_options: 'Base scope and Options',
  commercial: 'Commercial base bid and Options',
  scopes: 'Multiple scopes',
};

export const GENERAL_CONDITIONS_LABEL = 'General conditions';

export function splitGroups(groups) {
  const list = [...(groups || [])].sort((a, b) => num(a.sort_order) - num(b.sort_order));
  return {
    generalConditions: list.find(g => g.is_general_conditions) || null,
    options: list.filter(g => !g.is_general_conditions),
  };
}

// True once any Choice carries its own general conditions.
export const gcByChoice = choices => (choices || []).some(c => c?.gc_price !== null && c?.gc_price !== undefined);

export function sortedChoices(job, choices) {
  if (job?.estimate_mode !== 'multi') return [];
  return [...(choices || [])].sort((a, b) => num(a.sort_order) - num(b.sort_order));
}

export function isSigned(job) {
  return !!(job?.contract_finalized_at || job?.contract_signatures?.owner?.signature);
}

// Older unsigned estimates saved names like "Option A". Customers now call
// those Choices. Signed records are left exactly as they were.
export function choiceTitle(label, { signed = false } = {}) {
  const text = String(label || '').trim();
  return signed ? text : text.replace(/^Option(?=\s+[A-Z0-9]\b)/i, 'Choice');
}

// "Choice A: Full remodel" becomes { tag: 'Choice A', name: 'Full remodel' }.
export function choiceParts(label, index = 0, opts) {
  const text = choiceTitle(label, opts);
  const match = text.match(/^(Choice\s+[A-Z0-9]+)\s*(?:[:.\-]\s*)?(.*)$/i);
  if (match) return { tag: match[1], name: match[2] || '' };
  return { tag: `Choice ${String.fromCharCode(65 + index)}`, name: text };
}

// The price of the base scope. After submit, job_financials holds the total,
// and the base is remembered on the job.
export function basePrice(job, contractPrice) {
  if (job?.estimate_groups_submitted_at && job.estimate_base_price != null) return num(job.estimate_base_price);
  return num(contractPrice ?? job?.contract_price);
}

export function estimateType({ job, choices, groups, contractPrice }) {
  const picks = sortedChoices(job, choices);
  if (picks.length) return 'choices';
  if (isScopes(job)) return 'scopes';
  const { options } = splitGroups(groups);
  if (!options.length) return 'single';
  if (job?.project_type === 'commercial') return 'commercial';
  const hasBase = basePrice(job, contractPrice) > 0 || baseScope(job).length > 0;
  return hasBase ? 'base_options' : 'options';
}

export function baseScope(job) {
  if (job?.estimate_groups_submitted_at && job.estimate_base_scope_items) return job.estimate_base_scope_items;
  return job?.scope_items || [];
}

// What is selected when the customer opens the estimate.
export function initialSelection({ job, choices, groups }) {
  const picks = sortedChoices(job, choices);
  const saved = picks.find(c => c.id === job?.selected_scope_option_id);
  const recommended = picks.find(c => c.id === job?.recommended_scope_option_id);
  return {
    choiceId: saved?.id || recommended?.id || null,
    savedChoiceId: saved?.id || null,
    optionIds: keepable(splitGroups(groups).options, splitGroups(groups).options.filter(g => g.included).map(g => g.id)),
  };
}

// The live total. General conditions are added once, and only when something
// is actually being bought.
export function computeTotals({ job, choices, groups, contractPrice, choiceId, optionIds, bundles: offered }) {
  const picks = sortedChoices(job, choices);
  const choice = picks.length ? picks.find(c => c.id === choiceId) || null : null;
  const base = picks.length ? num(choice?.price) : basePrice(job, contractPrice);
  const { options, generalConditions } = splitGroups(groups);
  const wanted = new Set(optionIds || []);
  const selected = options.filter(o => wanted.has(o.id));
  const optionsTotal = cents(selected.reduce((s, o) => s + num(o.price), 0));
  const perChoice = !!generalConditions && gcByChoice(picks);
  const rule = generalConditions?.gc_config || null;
  const gcApplies = !!generalConditions && (rule ? base + optionsTotal > 0
    : perChoice ? !!choice : !!choice || (!picks.length && base > 0) || selected.length > 0);
  const gc = !gcApplies ? 0 : rule ? percentPrice(rule, base + optionsTotal)
    : num(perChoice ? choice.gc_price : generalConditions.price);
  const bundles = isScopes(job) ? appliedBundles(offered, options, optionIds) : [];
  const savings = cents(bundles.reduce((s, b) => s + b.amount, 0));
  return {
    choice,
    selected,
    bundles,
    savings,
    base: cents(base),
    optionsTotal,
    generalConditions: cents(gc),
    generalConditionsApplies: gcApplies,
    total: cents(base + optionsTotal + gc - savings),
    // With separate scopes, at least one has to be picked.
    needsChoice: (picks.length > 0 && !choice) || (isScopes(job) && !hasScopePick(options, optionIds)),
    needsScope: isScopes(job) && !hasScopePick(options, optionIds),
  };
}

// Totals plus what is due, for one selection.
export function estimateSummary(input) {
  const totals = computeTotals(input);
  const { terms, source } = effectiveTerms(input.job, input.settings);
  return {
    ...totals,
    terms,
    termsSource: source,
    deposit: depositAmount(terms, totals.total),
    schedule: paymentSchedule(terms, totals.total),
    durationDays: durationDays({ job: input.job, choice: totals.choice, selected: totals.selected }),
  };
}

export function durationDays({ job, choice, selected }) {
  const fromTimeline = (job?.estimate_timeline || []).reduce((s, t) => s + num(t.duration_days), 0);
  const base = num(choice?.duration_days) || fromTimeline;
  const extra = choice || !(selected || []).length ? 0
    : (fromTimeline ? 0 : selected.reduce((s, o) => s + num(o.duration_days), 0));
  const total = base + extra;
  return total > 0 ? total : null;
}

export function durationLabel(days) {
  if (!days) return '';
  if (days <= 5) return `About ${days} working day${days === 1 ? '' : 's'}`;
  const weeks = Math.ceil(days / 5);
  return `About ${weeks} weeks`;
}

// ── Dates (calendar days, kept as YYYY-MM-DD so time zones cannot shift them) ──
export function isoDay(value, timeZone = 'America/Chicago') {
  if (!value) return null;
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function addDays(day, count) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function validDaysFor(job, settings) {
  return num(job?.estimate_valid_days) || num(settings?.default_estimate_valid_days) || DEFAULT_VALID_DAYS;
}

export function estimateDate(job, proposal, now = new Date()) {
  return isoDay(proposal?.sent_at || job?.proposal_sent_at || now.toISOString(), job?.timezone || undefined);
}

export function validUntil(job, settings, proposal, now = new Date()) {
  if (job?.estimate_valid_until) return job.estimate_valid_until;
  return addDays(estimateDate(job, proposal, now), validDaysFor(job, settings));
}

export function daysLeft(until, now = new Date()) {
  if (!until) return null;
  const today = isoDay(now.toISOString());
  return Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
}

export function longDate(day) {
  if (!day) return '';
  return new Date(`${isoDay(day)}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
}

export function projectTitle(job) {
  const own = String(job?.project_title || '').trim();
  if (own) return own;
  const type = String(job?.job_type || '').trim();
  if (job?.project_type === 'commercial' && String(job.property_name || '').trim()) {
    return [job.property_name.trim(), type].filter(Boolean).join(': ');
  }
  return type || 'Your project';
}

export function firstName(job) {
  return greetName(job?.client_first_name, job?.customer_contact || job?.customer_name, 'Hello');
}

export function fillTokens(text, job) {
  return String(text || '')
    .replace(/\{client_first_name\}/g, firstName(job))
    .replace(/\{project_title\}/g, projectTitle(job))
    .replace(/\{address\}/g, job?.project_address || 'your property');
}
