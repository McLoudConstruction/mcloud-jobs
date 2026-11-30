import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, textToRows, readRows, planImport, itemPrice } from '../lib/priceBook.js';

test('amounts read from spreadsheet text', () => {
  assert.equal(parseAmount('$1,234.50'), 1234.5);
  assert.equal(parseAmount('25%'), 25);
  assert.equal(parseAmount(''), null);
  assert.ok(Number.isNaN(parseAmount('call')));
  assert.ok(Number.isNaN(parseAmount('-4')));
  assert.ok(Number.isNaN(parseAmount('1,5')));
});

test('pasted rows with headings in any order', () => {
  const rows = readRows(textToRows('Cost\tItem\tType\n$4.25\t2x4 stud\t\n65\tCarpenter\tLabor'));
  assert.deepEqual(rows.map(r => [r.name, r.cost_type, r.unit_cost, r.error]), [['2x4 stud', 'material', 4.25, ''], ['Carpenter', 'labor', 65, '']]);
});

test('rows without headings use the stated order, and quoted commas survive', () => {
  const [r] = readRows(textToRows('"Tile, 12x24",sq ft,3.5,material,30,Tile'));
  assert.deepEqual([r.name, r.unit, r.unit_cost, r.margin_percent, r.trade], ['Tile, 12x24', 'sq ft', 3.5, 30, 'Tile']);
});

test('bad rows say why', () => {
  const rows = readRows([['Name', 'Cost', 'Type', 'Margin'], ['', '4'], ['A', 'x'], ['B', '1', 'widget'], ['C', '1', '', '100'], ['D', '']]);
  assert.deepEqual(rows.map(r => r.error), ['No name', 'Cost "x" is not a number', 'Unknown type "widget"', 'Margin must be 0 to under 100', 'No cost']);
});

test('an import adds, updates by name regardless of capitals, and never blanks a value', () => {
  const existing = [
    { id: '1', name: 'Stud', cost_type: 'material', unit: 'ea', unit_cost: '4.00', margin_percent: 30, active: true },
    { id: '2', name: 'Grout', cost_type: 'material', unit: 'bag', unit_cost: '18.00', margin_percent: null, active: true },
    { id: '3', name: 'Old', cost_type: 'material', unit_cost: '1.00', active: false },
  ];
  const plan = planImport(readRows([[' STUD ', '', '4.50'], ['Grout', '', '18'], ['Old', '', '1'], ['New', 'ea', '2'], ['New', 'ea', '3']]), existing);
  assert.deepEqual(plan.add.map(a => [a.name, a.unit_cost]), [['New', 3]]);
  assert.deepEqual(plan.update.map(u => [u.id, u.patch]), [['1', { unit_cost: 4.5 }], ['3', { active: true }]]);
  assert.equal(plan.same, 1);
});

test('selling price: material tax before margin, no tax on labor', () => {
  const defaults = { marginPercent: 25, taxPercent: 10 };
  assert.equal(itemPrice({ cost_type: 'material', unit_cost: '100' }, defaults).sellCents, 14667);
  assert.equal(itemPrice({ cost_type: 'labor', unit_cost: 75 }, defaults).sellCents, 10000);
  assert.equal(itemPrice({ cost_type: 'subcontractor', unit_cost: 900, margin_percent: 10 }, defaults).sellCents, 100000);
});
