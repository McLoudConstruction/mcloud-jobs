import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTotals } from '../lib/estimateModel.js';
import { percentPrice, percentLines, flatCost, missingCost } from '../lib/gcPercent.js';

const rule = { percent: 5, minimum: 250, flat_price: 714.29 };
const gc = { id: 'g', is_general_conditions: true, gc_config: rule };

test('the minimum covers small jobs and flat items sit on top', () => {
  assert.equal(percentPrice(rule, 3000), 964.29);
  assert.equal(percentPrice(rule, 20000), 1714.29);
  assert.equal(percentPrice(rule, 0), 0);
});

test('percentage general conditions follow the picks', () => {
  const groups = [gc, { id: 'o', price: 1000 }];
  const input = { job: {}, contractPrice: 20000, groups };
  assert.equal(computeTotals(input).total, 21714.29);
  assert.equal(computeTotals({ ...input, optionIds: ['o'] }).total, 22764.29);
  const choices = [{ id: 'a', price: 10000 }, { id: 'b', price: 6000 }];
  const multi = { job: { estimate_mode: 'multi' }, choices, groups: [gc] };
  assert.equal(computeTotals(multi).generalConditions, 0);
  assert.equal(computeTotals({ ...multi, choiceId: 'b' }).total, 7014.29);
});

test('only checked flat items cost money, and a blank cost is flagged', () => {
  const lines = percentLines([
    { key: 'final_clean', label: 'Final Clean', treatment: 'percent', default_on: true, sort_order: 2 },
    { key: 'dumpster', label: 'Dumpster', treatment: 'flat', unit_cost: 500, default_on: true, sort_order: 1 },
    { key: 'permits', label: 'Permits', treatment: 'flat', unit_cost: null, default_on: true, sort_order: 3 },
  ]);
  assert.deepEqual(lines.map(l => l.key), ['dumpster', 'final_clean', 'permits']);
  assert.equal(flatCost(lines), 500);
  assert.deepEqual(missingCost(lines).map(l => l.key), ['permits']);
});
