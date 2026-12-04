import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPick, startPatches, keepable, scopeLayout, previewPicks } from '../lib/estimateScopes.js';
import { estimateType, initialSelection } from '../lib/estimateModel.js';
import { buildEstimateDocument, summarize, waitingForPick } from '../lib/estimateDocument.js';
import { builderTargets } from '../lib/estimateBuilder.js';
import { checkReadiness } from '../lib/readiness.js';
import { planKit, planDuplicate } from '../lib/kits.js';
import { renderEstimatePdf } from '../lib/pdf/estimatePdf.js';
import { glance } from '../lib/pagedEstimate.js';
import { multiScope } from './fixtures.mjs';
import { extractText, getDocumentProxy } from 'unpdf';

const rows = () => multiScope().groups.filter(g => !g.is_general_conditions);

test('a scope takes one way, and its add-ons leave with it', () => {
  assert.deepEqual(applyPick(rows(), [], 'niche', true), []);
  let ids = applyPick(rows(), [], 'tile', true);
  ids = applyPick(rows(), ids, 'niche', true);
  ids = applyPick(rows(), ids, 'acrylic', true);
  assert.deepEqual(ids, ['niche', 'acrylic']);
  ids = applyPick(rows(), [...ids, 'paint'], 'acrylic', false);
  assert.deepEqual(ids, ['paint']);
});

test('starting selected never leaves two ways in one scope', () => {
  const list = rows().map(r => ({ ...r, included: r.id === 'tile' }));
  assert.deepEqual(startPatches(list, 'acrylic', true), [{ id: 'tile', included: false }, { id: 'acrylic', included: true }]);
  assert.deepEqual(startPatches(rows(), 'niche', true), [{ id: 'tile', included: true }, { id: 'niche', included: true }]);
  assert.deepEqual(keepable(rows(), ['niche', 'floor']), ['floor']);
  assert.deepEqual(initialSelection({ job: multiScope().job, choices: [], groups: rows().map(r => ({ ...r, included: r.id === 'niche' })) }).optionIds, []);
});

test('the total is any scopes plus General Conditions on top', () => {
  const doc = buildEstimateDocument(multiScope());
  assert.equal(doc.type, 'scopes');
  assert.equal(estimateType(multiScope()), 'scopes');
  assert.deepEqual(doc.scopes.map(s => s.name), ['Shower', 'Hall floor', 'Kitchen counters']);
  assert.deepEqual(doc.options.map(o => o.label), ['Shower: Tile', 'Shower: Acrylic', 'Shower: Niche', 'Hall floor', 'Kitchen counters', 'Paint']);
  const none = summarize(doc, { optionIds: [] });
  assert.equal(none.total, 0);
  assert.equal(waitingForPick(doc, null, []), true);
  const some = summarize(doc, { optionIds: ['acrylic', 'niche', 'floor'] });
  assert.equal(some.total, 10450 + 522.5 + 650);
  assert.equal(waitingForPick(doc, null, ['floor']), false);
});

test('the builder previews every scope and keeps no base part', () => {
  const input = multiScope();
  const targets = builderTargets(input);
  assert.deepEqual(targets.map(t => t.kind), ['option', 'option', 'option', 'option', 'option', 'option', 'general']);
  assert.deepEqual(previewPicks(scopeLayout(input.scopes, rows())), ['tile', 'floor', 'counter']);
});

test('readiness asks for scope and price on each scope', () => {
  const input = { ...multiScope(), preparer: null };
  input.job.payment_terms = { kind: 'standard' };
  const keys = checkReadiness(input).block.map(b => b.key);
  assert.ok(!keys.includes('scope') && !keys.includes('price') && !keys.includes('general_conditions_price'), keys.join());
  input.groups = input.groups.map(g => (g.id === 'floor' ? { ...g, price: 0, scope_items: [] } : g));
  const after = checkReadiness(input).block.map(b => b.key);
  assert.ok(after.includes('option_price') && after.includes('choice_scope'));
});

test('a kit arrives as one more scope', () => {
  const input = multiScope();
  const kit = { label: 'Basement', option_pack: [{ label: 'Wet bar', scope_items: [] }] };
  const plan = planKit({ kit, items: [{ text: 'Frame walls' }], current: input });
  assert.deepEqual(plan.newScope.rows.map(r => [r.role, r.label]), [['choice', 'Basement'], ['addon', 'Wet bar']]);
  assert.equal(plan.jobPatch.scope_items, undefined);
  assert.equal(planKit({ kit: { label: 'Shower' }, items: [], current: input }).newScope, undefined);
});

test('copying an estimate keeps its scopes', () => {
  const input = multiScope();
  const plan = planDuplicate({ source: { ...input, choices: [] }, target: { job: {} } });
  assert.deepEqual(plan.scopes.map(s => s.sourceId), ['s1', 's2', 's3']);
  assert.equal(plan.groups.find(g => g.sourceId === 'niche').sourceScopeId, 's1');
  assert.equal(plan.groups.find(g => g.sourceId === 'niche').role, 'addon');
  assert.equal(plan.jobPatch.estimate_mode, 'scopes');
});

test('the printed estimate lists every scope', async () => {
  const doc = buildEstimateDocument(multiScope());
  const bytes = await renderEstimatePdf(doc);
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true });
  assert.ok(text.replace(/\s+/g, '').includes('SCOPESATAGLANCE'));
  for (const word of ['Shower: Acrylic', 'Kitchen counters', 'Pick your scopes', 'General Conditions']) assert.ok(text.includes(word), word);
  assert.ok(!/\$0(\.00)?\b/.test(text), 'no zero totals');
  assert.equal(glance(doc, '', () => '').find(r => r.key === 'Work').text, 'Three scopes, pick any or all');
});
