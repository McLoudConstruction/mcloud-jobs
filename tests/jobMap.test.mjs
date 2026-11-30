import test from 'node:test';
import assert from 'node:assert/strict';
import { groupByAddress, jobAddress, pinColor } from '../lib/jobMap.js';

const row = (id, job, view = 'progress') => ({ id, job, view });

test('jobs at one address share a pin, and jobs without one are listed', () => {
  const out = groupByAddress([row(1, { project_address: '1 Elm  St' }), row(2, { project_address: '1 elm st' }), row(3, {})]);
  assert.equal(out.places.length, 1);
  assert.equal(out.places[0].rows.length, 2);
  assert.equal(out.missing.length, 1);
});

test('the limit leaves the rest off', () => {
  const out = groupByAddress([row(1, { project_address: 'a' }), row(2, { project_address: 'b' })], 1);
  assert.equal(out.left, 1);
});

test('address parts are used when there is no single line, and pins are colored', () => {
  assert.equal(jobAddress({ project_street: '1 Elm', project_city: 'Lee', project_state: 'MO' }), '1 Elm, Lee, MO');
  assert.notEqual(pinColor('hold'), pinColor('progress'));
  assert.equal(pinColor('completed'), pinColor('something else'));
});
