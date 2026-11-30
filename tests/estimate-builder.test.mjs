import test from 'node:test';
import assert from 'node:assert/strict';
import { targetPrice, priceFollows, priceToSave } from '../lib/estimatePrice.js';
import { builderTargets, itemsFor, editRules, pastedCostLines, lineFromBook, nextChoiceLabel, meterSteps } from '../lib/estimateBuilder.js';
import { createSaver } from '../lib/autosave.js';

const mat = (id, q, p, extra = {}) => ({ id, category: 'material', quantity: q, unit_price: p, ...extra });
const lab = (id, q, p, extra = {}) => ({ id, category: 'labor', quantity: q, unit_price: p, ...extra });

// The calculation the older Pricing screen always used.
const older = (items, margin, tax) => {
  const m = items.filter(i => i.category !== 'labor').reduce((s, i) => s + i.quantity * i.unit_price, 0);
  const l = items.filter(i => i.category === 'labor').reduce((s, i) => s + i.quantity * i.unit_price, 0);
  const sub = m + m * (tax / 100) + l;
  return Math.round((margin > 0 && margin < 100 ? sub / (1 - margin / 100) : sub) * 100) / 100;
};

test('without per line margins the price matches the older screen to the cent', () => {
  const items = [mat('a', 3, 33.33), mat('b', 7, 1.07), lab('c', 1, 12345.67), lab('d', 12.5, 61.4)];
  for (const margin of [0, 17.5, 25, 35]) {
    for (const tax of [0, 8.6, 9.975]) {
      assert.equal(targetPrice(items, { marginPercent: String(margin), taxPercent: String(tax) }).sale, older(items, margin, tax), `${margin} ${tax}`);
    }
  }
  assert.equal(targetPrice(items, { marginPercent: '', taxPercent: '' }).sale, older(items, 0, 0));
});

test('margin order: line, estimate, price book, company; tax on materials only', () => {
  const company = { companyMarginPercent: 25, companyTaxPercent: 10 };
  const items = [mat('line', 1, 100, { margin_percent: 50, book_margin_percent: 40 }), mat('book', 1, 100, { book_margin_percent: 45 }), lab('co', 1, 75)];
  const p = targetPrice(items, company);
  assert.deepEqual([p.lines.line.sell, p.lines.book.sell, p.lines.co.sell], [220, 200, 100]);
  assert.equal(p.sale, 520);
  assert.equal(p.cost, 295);
  assert.ok(p.mixed);
  const typed = targetPrice(items, { ...company, marginPercent: 0, taxPercent: 0 });
  assert.deepEqual([typed.lines.line.sell, typed.lines.book.sell, typed.lines.co.sell], [200, 100, 75]);
});

test('a hand set price is not replaced, a calculated one follows, a minimum holds', () => {
  assert.ok(priceFollows({ saved: null, calculated: 10 }));
  assert.ok(priceFollows({ saved: '100.00', calculated: 100 }));
  assert.equal(priceFollows({ saved: 5000, calculated: 4210 }), false);
  assert.ok(priceFollows({ saved: 5000, calculated: 4210, minimum: 5000 }));
  assert.equal(priceToSave({ saved: 5000, calculated: 4210, minimum: 5000 }), 5000);
  assert.equal(priceToSave({ saved: 5000, calculated: 6000, minimum: 5000 }), 6000);
  assert.equal(priceToSave({ saved: 8000, calculated: 4210, minimum: 5000 }), 4210);
});

test('targets and their cost lines', () => {
  const job = { id: 'j', estimate_mode: 'multi', scope_items: [] };
  const targets = builderTargets({ job, choices: [{ id: 'c1', label: 'Choice A' }], groups: [{ id: 'o1', label: 'Bench' }, { id: 'g', is_general_conditions: true }] });
  assert.deepEqual(targets.map(t => t.kind), ['choice', 'option', 'general']);
  const items = [{ id: 1, option_id: 'c1' }, { id: 2, group_id: 'o1' }, { id: 3 }, { id: 4, option_id: 'c1', merged_from_group_id: 'o1' }];
  assert.deepEqual(itemsFor(targets[0], items).map(i => i.id), [1]);
  assert.deepEqual(itemsFor(targets[1], items).map(i => i.id), [2]);
  assert.deepEqual(builderTargets({ job: { id: 'j' }, choices: [], groups: [], contractPrice: 9 }).map(t => [t.key, t.price]), [['base', 9]]);
});

test('what may be changed', () => {
  assert.deepEqual([editRules({}).locked, editRules({}).manualPrice], [false, false]);
  assert.deepEqual([editRules({ proposal_sent_at: 'x' }).locked, editRules({ proposal_sent_at: 'x' }).manualPrice], [false, true]);
  assert.ok(editRules({ estimate_approved_at: 'x' }).locked);
  assert.ok(editRules({ estimate_groups_submitted_at: 'x' }).locked);
  assert.ok(editRules({ contract_finalized_at: 'x' }).locked);
});

test('pasted rows use the price book for anything left blank', () => {
  const book = [{ id: 'p', name: 'Thinset', cost_type: 'material', unit: 'bag', unit_cost: '14.50', margin_percent: 30, active: true },
    { id: 'q', name: 'Tile setter', cost_type: 'labor', unit_cost: 55, trade: 'Tile', active: true }];
  const { lines, errors } = pastedCostLines('thinset\t4\nTile setter\t16\nCustom curb\t1\tea\t$1,200\tsub\nBad\tx', book);
  assert.deepEqual(lines.map(l => [l.description, l.category, l.cost_type, l.quantity, l.unit_price, l.unit_label]), [
    ['Thinset', 'material', undefined, 4, 14.5, 'bag'],
    ['Tile setter', 'labor', 'labor', 16, 55, 'Tile'],
    ['Custom curb', 'labor', 'subcontractor', 1, 1200, null],
  ]);
  assert.equal(lines[0].book_margin_percent, 30);
  assert.equal(errors.length, 1);
  assert.equal(pastedCostLines('Description,Cost,Qty\nGrout,18,2', []).lines[0].quantity, 2);
  assert.equal(lineFromBook(book[0]).price_book_item_id, 'p');
});

test('choice names and the ready meter', () => {
  assert.equal(nextChoiceLabel([{ label: 'Choice A' }, { label: 'Option C' }]), 'Choice B');
  assert.deepEqual(meterSteps({ block: [{ key: 'option_price' }, { key: 'recommended' }] }).map(s => s.done), [true, false, false, true]);
});

test('autosave merges, keeps order, and retries what failed', async () => {
  const sent = [];
  let fail = true;
  const states = [];
  const saver = createSaver({
    delay: 5,
    onState: s => states.push(s.status),
    persist: async (key, patch) => {
      if (fail) { fail = false; throw new Error('offline'); }
      sent.push([key, patch]);
    },
  });
  saver.queue('a', { x: 1, y: 1 });
  saver.queue('a', { x: 2 });
  assert.equal(await saver.flush(), false);
  assert.equal(saver.state().message, 'offline');
  saver.queue('a', { y: 3 });
  assert.equal(await saver.flush(), true);
  assert.deepEqual(sent, [['a', { x: 2, y: 3 }]]);
  assert.equal(states.at(-1), 'saved');
});

test('an edit made while a save is running is sent after it', async () => {
  const sent = [];
  let release;
  const saver = createSaver({ delay: 1, persist: (k, p) => new Promise(done => { sent.push(p.v); release = done; }) });
  saver.queue('a', { v: 1 });
  await new Promise(r => setTimeout(r, 10));
  saver.queue('a', { v: 2 });
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(sent, [1]);
  release();
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(sent, [1, 2]);
  release();
  assert.equal(await saver.flush(), true);
});
