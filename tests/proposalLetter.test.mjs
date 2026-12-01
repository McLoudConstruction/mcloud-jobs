import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEstimateDocument, summarize } from '../lib/estimateDocument.js';
import { cleanTitle, hasDock, ctaLabel, askTarget, includedNames, paragraphs } from '../lib/proposalLetter.js';
import * as fx from './fixtures.mjs';

test('a staff test prefix never reaches the customer', () => {
  assert.equal(cleanTitle('TEST – RESEARCH BOT: Aging-in-place bathroom remodel'), 'Aging-in-place bathroom remodel');
  assert.equal(cleanTitle('Kitchen Remodel'), 'Kitchen Remodel');
  assert.equal(cleanTitle('Testing Lane Kitchen'), 'Testing Lane Kitchen');
  assert.equal(cleanTitle('TEST:'), 'TEST:');
});

test('the sticky bar shows only for an open estimate with something to pick', () => {
  const bath = buildEstimateDocument(fx.bathChoices());
  const kitchen = buildEstimateDocument(fx.kitchen());
  assert.equal(hasDock(bath), true);
  assert.equal(hasDock(bath, true), false);
  assert.equal(hasDock(kitchen), false);
});

test('the one button names the Choice', () => {
  const bath = buildEstimateDocument(fx.bathChoices());
  const a = bath.choices.find(c => c.recommended);
  assert.equal(ctaLabel('approve', a), `Approve ${a.tag}`);
  assert.equal(ctaLabel('continue', a), `Continue with ${a.tag}`);
  assert.equal(ctaLabel('signin', a), `Sign in to approve ${a.tag}`);
  assert.equal(ctaLabel('approve', null), 'Approve estimate');
  assert.equal(ctaLabel('continue', null), 'Continue to contract');
});

test('the total changes with the Choice and the Option, and general conditions count once', () => {
  const bath = buildEstimateDocument(fx.bathChoices());
  const [first, second] = bath.choices;
  const a = summarize(bath, { choiceId: first.id, optionIds: [] });
  const b = summarize(bath, { choiceId: second.id, optionIds: [] });
  assert.notEqual(a.total, b.total);

  const multi = buildEstimateDocument(fx.multiBath());
  const none = summarize(multi, { optionIds: [] });
  const one = summarize(multi, { optionIds: [multi.options[0].id] });
  const two = summarize(multi, { optionIds: [multi.options[0].id, multi.options[1].id] });
  assert.equal(none.generalConditionsApplies, false);
  assert.equal(two.generalConditions, one.generalConditions);
  assert.equal(two.total - one.total, multi.options[1].price);
});

test('a question is filed on the Choice being looked at, else a line or Option', () => {
  const bath = buildEstimateDocument(fx.bathChoices());
  const b = bath.choices[1];
  assert.equal(askTarget(bath, b.id).kind, 'choice');
  assert.equal(askTarget(bath, b.id).id, b.id);
  assert.equal(askTarget(bath, 'nope').id, bath.choices[0].id);
  const kitchen = buildEstimateDocument(fx.kitchen());
  assert.equal(askTarget(kitchen, null).kind, 'line');
  const multi = buildEstimateDocument(fx.multiBath());
  assert.equal(askTarget(multi, null).kind, 'option');
});

test('included lists and letter paragraphs', () => {
  assert.deepEqual(includedNames([{ text: 'Grab bars' }, { text: '' }, { text: 'Doorway' }]), ['Grab bars', 'Doorway']);
  assert.deepEqual(paragraphs('One.\n\nTwo.\n\n\nThree.'), ['One.', 'Two.', 'Three.']);
  assert.deepEqual(paragraphs(''), []);
});
