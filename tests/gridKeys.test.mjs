import test from 'node:test';
import assert from 'node:assert/strict';
import { nextRow } from '../lib/gridKeys.js';

test('arrows and Enter move between lines and stop at the ends', () => {
  assert.equal(nextRow('ArrowDown', false, 0, 3), 1);
  assert.equal(nextRow('Enter', false, 1, 3), 2);
  assert.equal(nextRow('Enter', true, 1, 3), 0);
  assert.equal(nextRow('ArrowUp', false, 0, 3), null);
  assert.equal(nextRow('ArrowDown', false, 2, 3), null);
  assert.equal(nextRow('a', false, 1, 3), null);
});
