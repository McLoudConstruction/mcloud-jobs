import test from 'node:test';
import assert from 'node:assert/strict';
import { appliedBundles, offerText, bundleOverlaps, unfinishedBundles } from '../lib/estimateBundles.js';
import { buildEstimateDocument, summarize, offersFor } from '../lib/estimateDocument.js';
import { checkReadiness } from '../lib/readiness.js';
import { planDuplicate } from '../lib/kits.js';
import { renderEstimatePdf } from '../lib/pdf/estimatePdf.js';
import { multiScope } from './fixtures.mjs';
import { extractText, getDocumentProxy } from 'unpdf';

const bundle = (extra = {}) => ({ id: 'b1', label: 'Wet areas', scope_ids: ['s1', 's2'], choice_ids: [], kind: 'amount', value: 750, sort_order: 0, ...extra });
const rows = () => multiScope().groups.filter(g => !g.is_general_conditions);
const withBundles = (...bundles) => ({ ...multiScope(), bundles });

test('a bundle needs every one of its scopes', () => {
  assert.deepEqual(appliedBundles([bundle()], rows(), ['tile']), []);
  assert.deepEqual(appliedBundles([bundle()], rows(), ['tile', 'floor']), [{ id: 'b1', label: 'Wet areas', amount: 750 }]);
});

test('a percentage is figured on those scopes, not their add-ons', () => {
  const [got] = appliedBundles([bundle({ kind: 'percent', value: 7.5 })], rows(), ['acrylic', 'niche', 'floor', 'counter']);
  assert.equal(got.amount, 750);
});

test('a bundle can be limited to a Choice', () => {
  const only = bundle({ choice_ids: ['tile'] });
  assert.equal(appliedBundles([only], rows(), ['acrylic', 'floor']).length, 0);
  assert.equal(appliedBundles([only], rows(), ['tile', 'floor']).length, 1);
});

test('savings never exceed what the scopes cost', () => {
  const got = appliedBundles([bundle({ value: 999999 }), bundle({ id: 'b2', sort_order: 1 })], rows(), ['tile', 'floor']);
  assert.deepEqual(got.map(b => b.amount), [12000]);
});

test('General Conditions is not reduced', () => {
  const doc = buildEstimateDocument(withBundles(bundle()));
  const picks = { optionIds: ['acrylic', 'floor'] };
  const totals = summarize(doc, picks);
  assert.equal(totals.savings, 750);
  assert.equal(totals.total, 10000 + 500 + 650 - 750);
  assert.deepEqual(offersFor(doc, totals), []);
  assert.deepEqual(offersFor(doc, summarize(doc, { optionIds: ['floor'] })).map(o => o.text), ['Save $750 when you do both Shower and Hall floor']);
});

test('offers, overlaps and unfinished bundles read plainly', () => {
  const doc = buildEstimateDocument(withBundles(bundle({ choice_ids: ['tile'] }), bundle({ id: 'half', scope_ids: ['s1'] })));
  assert.deepEqual(doc.bundles.map(b => b.id), ['b1']);
  assert.equal(offerText(doc.bundles[0], doc.scopes, doc.options), 'Save $750 when you do both Shower (Tile) and Hall floor');
  const other = bundle({ id: 'b2', scope_ids: ['s1', 's3'], choice_ids: ['acrylic'] });
  assert.equal(bundleOverlaps([bundle({ choice_ids: ['tile'] }), other], rows()).length, 0);
  assert.equal(bundleOverlaps([bundle(), other], rows()).length, 1);
  assert.equal(unfinishedBundles([bundle({ value: 0 })]).length, 1);
  assert.ok(checkReadiness(withBundles(bundle({ value: 0 }))).block.some(b => b.key === 'bundle'));
});

test('a submitted estimate shows the savings and keeps the saved price', () => {
  const input = withBundles(bundle());
  input.job = { ...input.job, estimate_groups_submitted_at: '2026-12-04T00:00:00Z', estimate_savings: [{ id: 'b1', label: 'Wet areas', amount: 750 }], scope_items: [] };
  input.contractPrice = 9000;
  const doc = buildEstimateDocument(input);
  const totals = summarize(doc, doc.selection);
  assert.deepEqual([totals.base, totals.savings, totals.total], [9750, 750, 9000]);
});

test('copying and printing carry the bundle', async () => {
  const plan = planDuplicate({ source: { ...withBundles(bundle({ choice_ids: ['tile'] })), choices: [] }, target: { job: {} } });
  assert.deepEqual(plan.bundles[0].sourceScopeIds, ['s1', 's2']);
  const bytes = await renderEstimatePdf(buildEstimateDocument(withBundles(bundle())));
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true });
  assert.ok(text.replace(/\s+/g, ' ').includes('Save $750 when you do both Shower and Hall floor.'));
});
