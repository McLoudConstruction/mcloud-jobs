import test from 'node:test';
import assert from 'node:assert/strict';
import { checklist, totals, wording, ruleQty } from '../lib/gcRules.js';
import { sizesFrom, missingSizes, planKitCosts, kitPrice, wordingFromBook } from '../lib/kitCosts.js';
import { lineFromBook, pastedCostLines } from '../lib/estimateBuilder.js';
import { computeTotals } from '../lib/estimateModel.js';
import { buildEstimateDocument, summarize } from '../lib/estimateDocument.js';
import { checkReadiness } from '../lib/readiness.js';

const rules = [
  { key: 'dumpster', label: 'Dumpster', customer_phrase: 'dumpsters', basis: 'per_days', every_days: 10, quantity: 1, rate: 500, sort_order: 1 },
  { key: 'permit', label: 'Permit', customer_phrase: 'permits', basis: 'per_job', quantity: 1, rate: null, sort_order: 2 },
  { key: 'supervision', label: 'Supervision', customer_phrase: 'daily supervision', basis: 'per_day', quantity: 1, rate: 50, sort_order: 3 },
  { key: 'mob', label: 'Mobilization', basis: 'per_week', quantity: 1, rate: 100, sort_order: 4 },
  { key: 'toilet', label: 'Toilet', basis: 'per_week', quantity: 1, rate: 40, default_on: false, sort_order: 5 },
  { key: 'other-city', label: 'KC permit', basis: 'per_job', quantity: 1, rate: 9, city: 'Kansas City', sort_order: 6 },
];

test('rule quantities follow the work days', () => {
  assert.equal(ruleQty(rules[0], 15), 2);
  assert.equal(ruleQty(rules[0], 7), 1);
  assert.equal(ruleQty(rules[2], 7), 7);
  assert.equal(ruleQty(rules[3], 6), 2);
  assert.equal(ruleQty(rules[1], ''), 1);
});

test('a blank cost holds the price, and typing it releases it', () => {
  const lines = checklist({ rules, days: 10, city: 'Lee\'s Summit' });
  assert.ok(!lines.some(l => l.key === 'other-city'));
  const open = totals(lines, 25);
  assert.equal(open.price, null);
  assert.deepEqual(open.missing.map(l => l.key), ['permit']);
  const filled = checklist({ rules, days: 10, saved: lines.map(l => (l.key === 'permit' ? { ...l, unit_cost: '200', costTyped: true } : l)) });
  const done = totals(filled, 25);
  assert.equal(done.cost, 500 + 200 + 500 + 200);
  assert.equal(done.price, 1866.67);
  const free = totals(lines.map(l => (l.key === 'permit' ? { ...l, noCharge: true } : l)), 0);
  assert.equal(free.price, 1200);
});

test('without work days there is no general conditions price', () => {
  const lines = checklist({ rules: rules.filter(r => r.key !== 'permit'), days: '' });
  assert.equal(totals(lines, 25).price, null);
  assert.equal(totals(lines, 25).needsDays, true);
});

test('typed quantities survive a change of work days', () => {
  const first = checklist({ rules, days: 5 });
  const edited = first.map(l => (l.key === 'supervision' ? { ...l, qty: 2, qtyTyped: true } : l));
  const next = checklist({ rules, days: 20, saved: edited });
  assert.equal(next.find(l => l.key === 'supervision').qty, 2);
  assert.equal(next.find(l => l.key === 'dumpster').qty, 2);
});

test('the client wording lists only what is on', () => {
  const w = wording(checklist({ rules, days: 5 }).filter(l => l.key !== 'mob'), { scope: 'Choice' });
  assert.equal(w.description, 'Dumpsters, permits and daily supervision for this Choice.');
  assert.equal(w.scope_items.length, 3);
});

const book = [
  { id: 'tile', name: 'Wall tile', cost_type: 'material', unit: 'sq ft', unit_cost: 4, scope_text: '', active: true },
  { id: 'demo', name: 'Demolition', cost_type: 'subcontractor', unit: 'job', unit_cost: 0, scope_text: null, active: true },
  { id: 'bar', name: 'Grab bar', cost_type: 'material', unit: 'ea', unit_cost: 30, scope_text: 'Grab bars with blocking', scope_detail: 'Anchored.', active: true },
];
const kitLines = [
  { price_book_item_id: 'demo', part_kind: 'all_choices', quantity: 1, qty_basis: 'fixed', sort_order: 1 },
  { price_book_item_id: 'tile', part_kind: 'choice', part_label: 'choice a', quantity: 1.1, qty_basis: 'wall_sf', sort_order: 2 },
  { price_book_item_id: 'bar', part_kind: 'choice', part_label: 'Choice B', quantity: 3, qty_basis: 'fixed', sort_order: 3 },
];

test('a kit works out quantities from the sizes and marks blank costs', () => {
  const sizes = sizesFrom({ roomLengthFt: 8, roomWidthFt: 5, showerWidthIn: 60, showerDepthIn: 36, wallHeightFt: 8 });
  assert.deepEqual(sizes, { floor_sf: 40, shower_floor_sf: 15, wall_sf: 88 });
  assert.deepEqual(missingSizes(kitLines, {}), ['wall_sf']);
  const plan = planKitCosts({ kitLines, book, sizes, targets: [{ kind: 'choice', id: '1', label: 'Choice A' }, { kind: 'choice', id: '2', label: 'Choice B' }] });
  assert.equal(plan[0].lines.length, 2);
  assert.equal(plan[0].lines[1].quantity, 96.8);
  assert.equal(plan[0].lines[0].needs_price, true);
  const held = kitPrice(plan[0].lines, { companyMarginPercent: 25, companyTaxPercent: 0 });
  assert.equal(held.price, null);
  assert.equal(held.waiting, 1);
  const full = kitPrice(plan[1].lines.slice(1), { companyMarginPercent: 25, companyTaxPercent: 0 });
  assert.equal(full.price, 120);
});

test('blank costs are only flagged once the migration is in', () => {
  assert.equal(lineFromBook({ id: 'x', name: 'Old', cost_type: 'material', unit_cost: 0 }, 1).needs_price, undefined);
  assert.equal(lineFromBook(book[1], 1).needs_price, true);
});

test('price book wording is added once', () => {
  const added = wordingFromBook([{ id: '1', text: 'Demo' }], [{ price_book_item_id: 'bar' }, { price_book_item_id: 'bar' }], book);
  assert.deepEqual(added.map(l => l.text), ['Demo', 'Grab bars with blocking']);
  assert.equal(wordingFromBook(added, [{ price_book_item_id: 'bar' }], book), null);
  assert.equal(wordingFromBook([], [{ price_book_item_id: 'tile' }], book), null);
});

const choices = [
  { id: 'a', label: 'Choice A', price: 1000, gc_price: 300, gc_description: 'A site costs.', gc_scope_items: [{ id: 'g1', text: 'Supervision' }], sort_order: 0 },
  { id: 'b', label: 'Choice B', price: 600, gc_price: 100, gc_description: 'B site costs.', gc_scope_items: [], sort_order: 1 },
];
const groups = [{ id: 'gc', is_general_conditions: true, label: 'General conditions', price: 300, included: true, scope_items: [] }];

test('each Choice is charged its own general conditions', () => {
  const job = { estimate_mode: 'multi', recommended_scope_option_id: 'a' };
  assert.equal(computeTotals({ job, choices, groups, choiceId: 'a' }).total, 1300);
  assert.equal(computeTotals({ job, choices, groups, choiceId: 'b' }).total, 700);
  const plain = choices.map(({ gc_price, ...c }) => c);
  assert.equal(computeTotals({ job, choices: plain, groups, choiceId: 'b' }).total, 900);
});

test('the client document follows the picked Choice', () => {
  const doc = buildEstimateDocument({ job: { estimate_mode: 'multi', recommended_scope_option_id: 'a' }, choices, groups, media: [], settings: {} });
  const b = summarize(doc, { choiceId: 'b', optionIds: [] });
  assert.equal(b.total, 700);
  assert.equal(b.general.description, 'B site costs.');
  assert.equal(b.general.perChoice, true);
  assert.ok(!JSON.stringify(doc).includes('unit_cost'));
});

test('readiness blocks blank costs and a Choice without general conditions', () => {
  const job = { estimate_mode: 'multi' };
  const r = checkReadiness({ job, choices: [choices[0], { ...choices[1], gc_price: null }], groups, settings: {}, unpricedCosts: 2 });
  assert.ok(r.block.some(b => b.key === 'unpriced_costs' && b.text.startsWith('2 cost lines')));
  assert.ok(r.block.some(b => b.key === 'general_conditions_price' && b.text.includes('Choice B')));
});
