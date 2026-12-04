import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateFormula, isFormula } from '../lib/cellMath.js';
import { purchaseQty, quantityPatch, wastePatch, dropWaste } from '../lib/waste.js';
import { EMPTY_JOB, samePerson, contactRow, contactFill, addressFromContact } from '../lib/newJob.js';

test('sums in a cell', () => {
  assert.equal(evaluateFormula('=12*14'), 168);
  assert.equal(evaluateFormula('= 12 x 14'), 168);
  assert.equal(evaluateFormula('=(8+6)*7.5/2'), 52.5);
  assert.equal(evaluateFormula('=2+3*4'), 14);
  assert.equal(evaluateFormula('=$1,200+10%'), 1200.1);
  assert.equal(evaluateFormula('=100*10%'), 10);
  assert.equal(evaluateFormula('=10/3'), 3.3333);
  for (const bad of ['=', '=12*', '=1/0', '=2-5', '=abc', '=alert(1)', '=(2', '=1..2', '12*14']) assert.equal(evaluateFormula(bad), null, bad);
  assert.equal(isFormula('12'), false);
});

test('waste: the quantity is what gets bought', () => {
  assert.equal(purchaseQty(100, 10), 110);
  assert.equal(purchaseQty(12, 10), 14);
  assert.equal(purchaseQty(2.5, 10, false), 2.75);
  const line = { quantity: 100, qty_source: null };
  const added = wastePatch(line, { percent: '10' });
  assert.deepEqual([added.quantity, added.qty_source.waste.net], [110, 100]);
  const retyped = quantityPatch({ ...line, ...added }, '200');
  assert.deepEqual([retyped.quantity, retyped.qty_source.waste.net], [220, '200']);
  assert.deepEqual(wastePatch({ ...line, ...added }, { percent: '' }), { quantity: 100, qty_source: null });
  assert.deepEqual(dropWaste({ ...line, ...added }), { quantity: 100, qty_source: null });
  assert.deepEqual(quantityPatch(line, '7'), { quantity: '7', qty_source: null });
  const shower = wastePatch({ quantity: 90, qty_source: { kind: 'shower', input: {} } }, { percent: '5' });
  assert.equal(shower.qty_source.kind, 'shower');
});

test('new job links one person and saves the home address', () => {
  const form = { ...EMPTY_JOB, first_name: 'Jane', last_name: 'Doe', customer_phone: '(913) 555-1212', project_street: '12 Oak St', project_city: 'Raytown' };
  assert.equal(samePerson([{ id: 'a', name: 'jane doe', contact_phone: '913-555-1212' }], form).id, 'a');
  assert.equal(samePerson([{ id: 'a', name: 'John Doe', contact_phone: '913-555-1212' }], form), null);
  assert.equal(contactRow(form).address_street, '12 Oak St');
  assert.ok(!('address_street' in contactRow({ ...form, project_type: 'commercial', company: 'Co' })));
  const fill = contactFill({ contact_phone: '1', contact_type: 'Residential - Homeowner' }, form);
  assert.ok(!('contact_phone' in fill) && fill.address_city === 'Raytown');
  assert.equal(addressFromContact({ address_street: '9 Elm' }, { ...form, project_street: '' }).project_street, '9 Elm');
  assert.deepEqual(addressFromContact({ address_street: '9 Elm' }, form), {});
});

