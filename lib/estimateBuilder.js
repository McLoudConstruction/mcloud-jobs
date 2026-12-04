// Rules for the one screen estimate. Pure functions.
import { sortedChoices, splitGroups, basePrice, isSigned } from './estimateModel.js';
import { isScopes, scopeLayout, orderedRows, pickLabel } from './estimateScopes.js';
import { textToRows, parseAmount, parseType, nameKey } from './priceBook.js';

// Everything that gets its own scope, costs and price.
export function builderTargets({ job, choices, groups, contractPrice, scopes }) {
  const picks = sortedChoices(job, choices);
  const { options, generalConditions } = splitGroups(groups);
  const targets = isScopes(job) ? [] : picks.length
    ? picks.map((c, i) => ({ key: `choice:${c.id}`, kind: 'choice', id: c.id, label: c.label || `Choice ${String.fromCharCode(65 + i)}`, row: c, price: c.price, scope: c.scope_items }))
    : [{ key: 'base', kind: 'base', id: job.id, label: options.length ? 'Base scope' : 'Estimate', row: job, price: basePrice(job, contractPrice), scope: job.scope_items }];
  const layout = isScopes(job) ? scopeLayout(scopes, options) : null;
  for (const o of layout ? orderedRows(layout) : options) targets.push({ key: `option:${o.id}`, kind: 'option', id: o.id, label: layout ? pickLabel(layout, o) : o.label || 'Option', row: o, price: o.price, scope: o.scope_items });
  if (generalConditions) {
    const g = generalConditions;
    targets.push({ key: `general:${g.id}`, kind: 'general', id: g.id, label: g.label || 'General conditions', row: g, price: g.price, scope: g.scope_items });
  }
  return targets;
}

export const SOURCE_TABLE = { base: 'jobs', choice: 'estimate_scope_options', option: 'estimate_groups', general: 'estimate_groups' };

export function costTargetKey(item) {
  if (item.group_id) return `group:${item.group_id}`;
  if (item.option_id) return `choice:${item.option_id}`;
  return 'base';
}

export function itemsFor(target, items) {
  const want = target.kind === 'base' ? 'base' : target.kind === 'choice' ? `choice:${target.id}` : `group:${target.id}`;
  // Rows copied in from a submitted Option are not part of any editable target.
  return items.filter(i => !i.merged_from_group_id && costTargetKey(i) === want);
}

export function scopeFields(target) {
  if (target.kind === 'choice') return { option_id: target.id, group_id: null };
  if (target.kind === 'base') return { option_id: null, group_id: null };
  return { option_id: null, group_id: target.id };
}

// What may be changed.
//   locked      signed, approved or submitted by the customer: view only
//   manualPrice sent: costs and wording save, the price changes only on request
export function editRules(job) {
  if (isSigned(job)) return { locked: true, manualPrice: true, reason: 'The contract is signed, so this estimate is view only.' };
  if (job.estimate_groups_submitted_at) return { locked: true, manualPrice: true, reason: 'The customer has submitted their picks. Unlock it to make changes.' };
  if (job.estimate_approved_at) return { locked: true, manualPrice: true, reason: 'The customer has approved this estimate, so it is view only.' };
  if (job.proposal_sent_at) return { locked: false, manualPrice: true, reason: 'This estimate has been sent. Prices change only when you press Update price.' };
  return { locked: false, manualPrice: false, reason: '' };
}

const HEADINGS = {
  description: ['description', 'item', 'name', 'item name'],
  quantity: ['qty', 'quantity', 'hours'],
  unit: ['unit', 'units', 'uom'],
  unit_price: ['cost', 'unit cost', 'price', 'unit price', 'rate'],
  cost_type: ['type', 'cost type'],
};
const ORDER = ['description', 'quantity', 'unit', 'unit_price', 'cost_type'];

export function findBookItem(book, name, type) {
  const key = nameKey(name);
  const same = (book || []).filter(b => b.active !== false && nameKey(b.name) === key);
  return type ? same.find(b => b.cost_type === type) || null : same.find(b => b.cost_type === 'material') || same[0] || null;
}

// A cost line made from a price book item.
export function lineFromBook(item, quantity = 1, trade = '') {
  const material = item.cost_type === 'material';
  return {
    category: material ? 'material' : 'labor',
    ...(material ? {} : { cost_type: item.cost_type }),
    description: item.name,
    quantity,
    // Labor lines keep the trade in unit_label, as the rest of the app expects.
    unit_label: material ? item.unit || null : item.trade || trade || null,
    unit_price: Number(item.unit_cost) || 0,
    book_margin_percent: item.margin_percent ?? null,
    price_book_item_id: item.id,
    source: 'manual',
    // A book item with no cost yet holds the price back until one is typed.
    // (The wording column shows migration 207 has been run.)
    ...(Number(item.unit_cost) > 0 || !('scope_text' in item) ? {} : { needs_price: true }),
  };
}

// Rows pasted from a spreadsheet. Columns: Description, Qty, Unit, Cost, Type,
// or a heading row naming them. A blank cost is filled from the price book.
export function pastedCostLines(text, book, trade = '') {
  const rows = textToRows(text);
  if (!rows.length) return { lines: [], errors: [] };
  const first = rows[0].map(c => String(c).trim().toLowerCase());
  const found = first.map(h => Object.keys(HEADINGS).find(k => HEADINGS[k].includes(h)) || null);
  const header = found.includes('description') && found.some((k, i) => k && i !== found.indexOf('description'));
  const columns = header ? found : ORDER;
  const lines = [];
  const errors = [];
  rows.slice(header ? 1 : 0).forEach((cells, i) => {
    const raw = {};
    columns.forEach((k, n) => { if (k) raw[k] = String(cells[n] ?? '').trim(); });
    const row = i + (header ? 2 : 1);
    if (!raw.description) return errors.push(`Row ${row}: no description`);
    const typed = raw.cost_type ? parseType(raw.cost_type) : null;
    if (raw.cost_type && !typed) return errors.push(`Row ${row}: unknown type "${raw.cost_type}"`);
    const qty = parseAmount(raw.quantity);
    const price = parseAmount(raw.unit_price);
    if (Number.isNaN(qty)) return errors.push(`Row ${row}: quantity "${raw.quantity}" is not a number`);
    if (Number.isNaN(price)) return errors.push(`Row ${row}: cost "${raw.unit_price}" is not a number`);
    const match = findBookItem(book, raw.description, typed);
    if (match) {
      const line = lineFromBook(match, qty ?? 1, trade);
      if (price !== null) { line.unit_price = price; if (price > 0) delete line.needs_price; }
      if (raw.unit && line.category === 'material') line.unit_label = raw.unit;
      return lines.push(line);
    }
    const type = typed || 'material';
    const material = type === 'material';
    return lines.push({
      category: material ? 'material' : 'labor',
      ...(material ? {} : { cost_type: type }),
      description: raw.description,
      quantity: qty ?? 1,
      unit_label: material ? raw.unit || null : trade || null,
      unit_price: price ?? 0,
      source: 'manual',
    });
  });
  return { lines, errors };
}

// The four things the ready meter shows.
export const METER = [
  { label: 'Scope', keys: ['customer', 'address', 'scope', 'choice_scope'] },
  { label: 'Price', keys: ['unpriced_costs', 'price', 'bundle', 'option_price', 'general_conditions', 'general_conditions_price'] },
  { label: 'Recommended', keys: ['recommended', 'recommendation'] },
  { label: 'Terms', keys: ['terms'] },
];

export function meterSteps(readiness) {
  return METER.map(step => ({ ...step, done: !readiness.block.some(b => step.keys.includes(b.key)) }));
}

export function nextChoiceLabel(choices) {
  const used = new Set((choices || []).map(c => String(c.label).match(/^(?:Choice|Option)\s+([A-Z])\b/i)?.[1]?.toUpperCase()).filter(Boolean));
  for (let i = 0; i < 26; i += 1) {
    const letter = String.fromCharCode(65 + i);
    if (!used.has(letter)) return `Choice ${letter}`;
  }
  return 'Choice';
}
