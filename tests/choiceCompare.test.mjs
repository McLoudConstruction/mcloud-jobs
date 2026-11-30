import test from 'node:test';
import assert from 'node:assert/strict';
import { compareChoices } from '../lib/choiceCompare.js';

const line = text => ({ text });

test('shared, added and left out lines against the first Choice', () => {
  const out = compareChoices([
    { id: 'a', label: 'Choice A', price: 100, scope: [line('Demo'), line('Tile  walls'), line('Paint')] },
    { id: 'b', label: 'Choice B', price: 140, scope: [line('demo'), line('Tile walls'), line('Heated floor')] },
  ]);
  assert.deepEqual(out.shared, ['Demo', 'Tile  walls']);
  assert.deepEqual(out.others[0].added, ['Heated floor']);
  assert.deepEqual(out.others[0].removed, ['Paint']);
  assert.equal(out.others[0].changes, 2);
  assert.equal(out.others[0].difference, 40);
});

test('nothing to compare with one Choice, and no price difference without prices', () => {
  assert.equal(compareChoices([{ id: 'a', scope: [] }]), null);
  const out = compareChoices([{ id: 'a', price: 10, scope: [line('x')] }, { id: 'b', price: null, scope: [] }]);
  assert.equal(out.others[0].difference, null);
  assert.equal(out.others[0].empty, true);
});
