import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEstimateDocument } from '../lib/estimateDocument.js';
import { differences, glance, lastLabel, optionAllowance, pagedSections, resolveView } from '../lib/pagedEstimate.js';
import * as fx from './fixtures.mjs';

const ids = list => list.map(s => s.id);

test('page by page is the default until a link or the visitor asks otherwise', () => {
  assert.equal(resolveView('', null), 'paged');
  assert.equal(resolveView('?view=scroll', null), 'scroll');
  assert.equal(resolveView('?view=paged', 'scroll'), 'paged');
  assert.equal(resolveView('', 'scroll'), 'scroll');
  assert.equal(resolveView('?view=nonsense', 'junk'), 'paged');
});

test('the quick facts carry no price', () => {
  const doc = buildEstimateDocument(fx.bathChoices());
  const rows = glance(doc, '', c => (c.id === 'cA' ? 'About 3 weeks' : 'About 2 weeks'));
  assert.deepEqual(rows.map(r => r.key), ['Where', 'Work', 'Choices', 'Time'].filter(k => k !== 'Where' || doc.projectAddress));
  assert.match(rows.find(r => r.key === 'Time').text, /About 3 weeks \(Choice A\), about 2 weeks \(Choice B\), or /);
  assert.doesNotMatch(JSON.stringify(rows), /\$/);
});

test('a Choice estimate opens with the introduction, then the rest in order', () => {
  const doc = buildEstimateDocument(fx.bathChoices());
  assert.deepEqual(ids(pagedSections(doc, { cta: { mode: 'continue' } })), ['about', 'overview', 'price', 'included', 'timeline', 'next']);
  assert.deepEqual(ids(pagedSections({ ...doc, signed: true })).slice(0, 2), ['overview', 'price']);
});

test('sections with nothing to show are left out', () => {
  const doc = buildEstimateDocument(fx.kitchen());
  const bare = { ...doc, choices: [], options: [], baseLines: [], materials: [], generalConditions: null, timeline: [], assumptions: [], exclusions: [], company: {} };
  assert.deepEqual(ids(pagedSections(bare)), ['about', 'overview', 'price', 'next']);
});

test('the last section only promises signing when it can happen', () => {
  const doc = buildEstimateDocument(fx.bathChoices());
  assert.equal(lastLabel(doc, false, { mode: 'continue' }), 'Sign');
  assert.equal(lastLabel(doc, false, { mode: 'signin' }), 'Approve');
  assert.equal(lastLabel(doc, true, { mode: 'continue' }), 'Next step');
  assert.equal(lastLabel(doc, false, null), 'Next step');
  assert.equal(lastLabel({ ...doc, sent: false }, false, { mode: 'approve' }), 'Next step');
});

test('Choices are split into what differs and what is the same', () => {
  const { different, same } = differences(buildEstimateDocument(fx.bathChoices()));
  assert.ok(different.length > 0);
  assert.ok(same.every(r => r.same));
  assert.deepEqual(differences(buildEstimateDocument(fx.kitchen())), { different: [], same: [] });
});

test('room is held for the Options not yet ticked', () => {
  const doc = buildEstimateDocument(fx.multiBath());
  assert.equal(optionAllowance(doc, [], 30), 90);
  assert.equal(optionAllowance(doc, doc.options.map(o => o.id), 30), 0);
});
