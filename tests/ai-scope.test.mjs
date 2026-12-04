import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanDraft, newSuggestions, applySuggestions } from '../lib/aiScope.js';

test('a reply is cleaned: empty scopes, unknown trades and long dashes go', () => {
  const draft = cleanDraft({
    scopes: [
      { title: 'Shower', lines: [{ text: 'Demo — haul off', detail: '' }, { text: '' }], trade_actions: [{ description: 'Set pan', trade: 'Wizardry', quantity: 'x' }] },
      { title: 'Nothing', lines: [] },
    ],
    general_conditions: [{ key: 'dumpster' }, { key: 'dumpster' }, { key: 'made_up', label: 'Lift Rental' }, {}],
  }, { trades: ['Plumbing'], itemKeys: ['dumpster'] });
  assert.equal(draft.scopes.length, 1);
  assert.deepEqual(draft.scopes[0].lines, [{ text: 'Demo, haul off' }]);
  assert.deepEqual(draft.scopes[0].actions, [{ description: 'Set pan', trade: 'Other', unit_label: null, quantity: 1 }]);
  assert.deepEqual(draft.generalConditions.map(g => g.key || g.label), ['dumpster', 'Lift Rental']);
});

test('suggestions check items already listed and add new ones without a price', () => {
  const lines = [{ key: 'dumpster', label: 'Dumpster', on: false }, { key: 'final_clean', label: 'Final Clean', on: true }];
  const fresh = newSuggestions([{ key: 'dumpster', label: '' }, { key: 'final_clean', label: '' }, { key: null, label: 'Lift Rental' }], lines);
  assert.equal(fresh.length, 2);
  const out = applySuggestions(lines, fresh, 1);
  assert.equal(out[0].on, true);
  assert.deepEqual(out[2], { key: 'custom-1-1', label: 'Lift Rental', treatment: 'flat', on: true, qty: 1, unit_cost: null });
  assert.equal(lines[0].on, false);
});
