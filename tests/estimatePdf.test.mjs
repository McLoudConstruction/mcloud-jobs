import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { buildEstimateDocument } from '../lib/estimateDocument.js';
import { renderEstimatePdf } from '../lib/pdf/estimatePdf.js';
import { createShell, PAGE } from '../lib/pdf/shell.js';
import { evenBreaks } from '../lib/pdf/table.js';
import { processSteps } from '../lib/pdf/intro.js';
import { bathChoices, kitchen, multiBath } from './fixtures.mjs';
import { extractText, getDocumentProxy } from 'unpdf';

const pages = async input => (await PDFDocument.load(await renderEstimatePdf(buildEstimateDocument(input)))).getPageCount();
const withLines = count => {
  const input = bathChoices();
  const first = input.choices[0].scope_items[0];
  input.choices[0].scope_items = Array.from({ length: count }, (_, i) => ({ ...first, id: `x${i}`, text: `Scope line ${i + 1} with enough words to wrap onto a second line of the table`, compare_key: `k${i}` }));
  return input;
};

test('measuring a block draws nothing and adds no page', async () => {
  const company = { brandName: 'McLoud Construction', legalName: 'McLoud Contracting, LLC' };
  const shell = await createShell({ title: 't', heading: 'ESTIMATE', number: '1', company });
  const height = shell.measure(() => { shell.paragraph('word '.repeat(4000)); shell.newPage(); });
  assert.ok(height > PAGE.bottom - PAGE.top);
  assert.equal(shell.pdf.getPageCount(), 1);
  assert.equal(shell.y, PAGE.top);
});

test('a Choice slightly over a page is set tighter and does not spill', async () => {
  const short = await pages(withLines(4));
  assert.equal(await pages(withLines(9)), short);
});

test('a Choice far longer than a page still prints', async () => {
  assert.ok(await pages(withLines(40)) > await pages(withLines(4)));
});

test('an open estimate has an introduction page and a signed one does not', async () => {
  const input = kitchen();
  const open = await pages(input);
  const signed = await pages({ ...kitchen(), job: { ...input.job, contract_finalized_at: '2026-11-30T00:00:00Z' } });
  assert.ok(signed < open);
});

test('a client issued contract is not described as ours to sign', () => {
  const steps = processSteps({ choices: [], options: [], clientContract: true });
  assert.equal(steps[1][0], 'Approve the work');
});

test('signing wording follows where the customer signs', () => {
  const doc = { choices: [{}], options: [] };
  assert.match(processSteps({ ...doc, signFromEstimate: true })[1][1], /on your online estimate and sign/);
  assert.match(processSteps(doc)[1][1], /in your customer portal and sign/);
});

test('rows that run onto a second page are shared evenly', () => {
  assert.deepEqual([...evenBreaks(Array(12).fill(50), 500, 500, 30)], [6]);
  assert.deepEqual([...evenBreaks(Array(21).fill(50), 500, 500)], [7, 14]);
  assert.equal(evenBreaks(Array(5).fill(50), 500, 500, 30).size, 0);
});

test('a long project summary does not push the introduction onto a second page', async () => {
  const words = 'a longer sentence about conditions on site that a customer should understand before work begins. ';
  const input = bathChoices();
  const long = { ...input, job: { ...input.job, description: words.repeat(14) } };
  assert.equal(await pages(long), await pages(bathChoices()));
});

test('add-ons print on an estimate that has Choices', async () => {
  const extras = multiBath().groups.filter(g => !g.is_general_conditions);
  const bytes = await renderEstimatePdf(buildEstimateDocument({ ...bathChoices(), groups: extras }));
  const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: true });
  // Tracked labels come out of the PDF with a space between letters.
  const flat = text.replace(/\s+/g, '');
  assert.match(flat, /ADD-ONSATAGLANCE/);
  for (const [i, extra] of extras.entries()) {
    assert.ok(flat.includes(extra.label.replace(/\s+/g, '')), extra.label);
    assert.ok(flat.includes(`ADD-ON${i + 1}`));
  }
  assert.match(flat, /19,850\.00/);
});
