import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEstimateDocument, summarize, compareChoices } from '../lib/estimateDocument.js';
import { LEGACY_DEPOSIT_SENTENCE } from '../lib/paymentTerms.js';
import * as fx from './fixtures.mjs';

const secretKeys = /margin|cost|tax_percent|projected|internal|storage_path/i;
function everyKey(value, out = []) {
  if (Array.isArray(value)) value.forEach(v => everyKey(v, out));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { out.push(k); everyKey(v, out); }
  return out;
}

test('the document carries no cost, margin or storage fields', () => {
  for (const input of [fx.kitchen(), fx.bathChoices(), fx.multiBath(), fx.commercial()]) {
    assert.deepEqual(everyKey(buildEstimateDocument(input)).filter(k => secretKeys.test(k)), []);
  }
});

test('sample totals match the sample estimates', () => {
  const kitchen = buildEstimateDocument(fx.kitchen());
  assert.equal(summarize(kitchen, kitchen.selection).total, 22000);
  assert.equal(summarize(kitchen, kitchen.selection).deposit, 11000);

  const bath = buildEstimateDocument(fx.bathChoices());
  assert.equal(bath.type, 'choices');
  assert.deepEqual(bath.choices.map(c => c.tag), ['Choice A', 'Choice B', 'Choice C']);
  assert.deepEqual(bath.choices.map(c => summarize(bath, { choiceId: c.id }).total), [18500, 12750, 7250]);
  assert.equal(bath.selection.choiceId, 'cA');

  const multi = buildEstimateDocument(fx.multiBath());
  assert.equal(summarize(multi, { optionIds: ['o1', 'o2', 'o3'] }).total, 42000);
  assert.equal(summarize(multi, { optionIds: ['o3'] }).total, 9700);
  assert.equal(summarize(multi, { optionIds: [] }).total, 0);

  const com = buildEstimateDocument(fx.commercial());
  assert.equal(com.type, 'commercial');
  assert.equal(summarize(com, { optionIds: ['a1', 'a2', 'a3'] }).total, 22350);
  assert.equal(summarize(com, { optionIds: [] }).deposit, 0);
  assert.match(summarize(com, {}).termsText, /30 days/);
});

test('compare lists differences by compare group', () => {
  const rows = compareChoices(buildEstimateDocument(fx.bathChoices()));
  const toilet = rows.find(r => r.key === 'toilet');
  assert.equal(toilet.same, true);
  assert.equal(rows.find(r => r.key === 'door').same, false);
});

test('a submitted estimate shows the final scope and total only', () => {
  const input = fx.multiBath();
  input.job = { ...input.job, estimate_groups_submitted_at: '2026-11-20T00:00:00Z', estimate_base_price: 0, scope_items: [{ text: '[Hall Bathroom] Tile' }] };
  input.contractPrice = 15200;
  const doc = buildEstimateDocument(input);
  assert.equal(doc.options.length, 0);
  assert.equal(doc.type, 'single');
  assert.equal(summarize(doc, doc.selection).total, 15200);
  assert.equal(doc.baseLines.length, 1);
});

test('signed estimates keep their stored terms word for word', () => {
  const input = fx.kitchen();
  input.job = { ...input.job, contract_finalized_at: 'x', additional_terms: [{ text: LEGACY_DEPOSIT_SENTENCE }] };
  assert.deepEqual(buildEstimateDocument(input).assumptions, [LEGACY_DEPOSIT_SENTENCE]);
});

test('a saved proposal shows its own scope and price', () => {
  const doc = buildEstimateDocument({ ...fx.kitchen(), proposal: { id: 'p', name: 'Version 2', scope_items: [{ text: 'Only this' }], additional_terms: [], contract_price: 500 } });
  assert.equal(summarize(doc, doc.selection).total, 500);
  assert.deepEqual(doc.baseLines.map(l => l.text), ['Only this']);
  assert.deepEqual(doc.assumptions, []);
});

import { renderEstimatePdf, estimatePdfName } from '../lib/pdf/estimatePdf.js';
import { safeReturnPath, saveReturnPath, takeReturnPath } from '../lib/returnPath.js';

async function pdfPages(bytes) {
  const { getDocumentProxy, extractText } = await import('unpdf');
  const proxy = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(proxy, { mergePages: false });
  return text.map(t => t.replace(/\s+/g, ' '));
}

test('every sample renders a PDF with the right words', async () => {
  for (const make of [fx.kitchen, fx.bathChoices, fx.multiBath, fx.commercial]) {
    const doc = buildEstimateDocument(make());
    const pages = await pdfPages(await renderEstimatePdf(doc));
    const all = pages.join(' ');
    pages.forEach((page, i) => {
      assert.match(page, new RegExp(`PAGE ${i + 1} OF ${pages.length}`));
      assert.match(page, /DOING BUSINESS AS MCLOUD CONSTRUCTION/);
      assert.ok(page.includes(doc.number));
    });
    assert.doesNotMatch(all, /license|signature|alternate|McLoud's/i);
    assert.doesNotMatch(all, /fi (rm|nal|x)/);
    assert.match(all, /\(816\) 434-0517/);
  }
});

test('the PDF shows Choices, Options and one general conditions charge', async () => {
  const bath = (await pdfPages(await renderEstimatePdf(buildEstimateDocument(fx.bathChoices())))).join(' ');
  assert.match(bath, /CHOICE C/);
  assert.match(bath, /\$18,500\.00/);
  assert.match(bath, /50% of the selected total/);
  const multi = (await pdfPages(await renderEstimatePdf(buildEstimateDocument(fx.multiBath())))).join(' ');
  assert.match(multi, /\$42,000\.00/);
  assert.match(multi, /charged once/i);
});

test('a very long line flows onto more pages', async () => {
  const input = fx.kitchen();
  input.job.scope_items = [{ id: 'x', text: 'Long item', detail: 'word '.repeat(3000), amount: 1 }];
  const pages = await pdfPages(await renderEstimatePdf(buildEstimateDocument(input)));
  assert.ok(pages.length > 2);
});

test('unusual characters do not break the PDF', async () => {
  const input = fx.kitchen();
  input.job.description = 'Floor ≥ 5 mm \u{1F600} Zoë';
  assert.ok((await renderEstimatePdf(buildEstimateDocument(input))).length > 1000);
  assert.equal(estimatePdfName({ number: 'MC-2026-0100' }), 'McLoud-Estimate-MC-2026-0100.pdf');
});

test('return paths stay inside the customer pages', () => {
  assert.equal(safeReturnPath('/jobs/abc-1/proposal#next'), '/jobs/abc-1/proposal#next');
  for (const bad of ['https://evil.test', '//evil.test', '/jobs//evil', '/settings', '/jobs/../x y', 'javascript:alert(1)', '/jobs/a\\b']) assert.equal(safeReturnPath(bad), null, bad);
  const box = new Map();
  const store = { setItem: (k, v) => box.set(k, v), getItem: k => box.get(k) ?? null, removeItem: k => box.delete(k) };
  saveReturnPath('/jobs/1/proposal', store, 0);
  assert.equal(takeReturnPath(store, 1000), '/jobs/1/proposal');
  assert.equal(takeReturnPath(store, 1000), null);
  saveReturnPath('/jobs/1/proposal', store, 0);
  assert.equal(takeReturnPath(store, 3 * 3600 * 1000), null);
});
