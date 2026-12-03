import test from 'node:test';
import assert from 'node:assert/strict';
import { extractText, getDocumentProxy } from 'unpdf';
import { approvalStage, approvedSource } from '../lib/approval.js';
import { signedPortalPath, estimateDocumentPath, wantsDocument } from '../lib/portalHandoff.js';
import { safeReturnPath } from '../lib/returnPath.js';
import { threadsByItem, checkFamilyComment, findItem, publicMessage } from '../lib/itemThreads.js';
import { cleanEvents, summarizeEngagement } from '../lib/engagement.js';
import { buildInvoice, buildReceipt, buildChangeOrder, projectMoney, isEarlierSignedChange } from '../lib/billing.js';
import { renderInvoicePdf, renderReceiptPdf, renderChangeOrderPdf } from '../lib/pdf/billingPdf.js';
import { buildEstimateDocument, summarize } from '../lib/estimateDocument.js';
import { NOTICE_TEXT, NOTICE_VERSION } from '../lib/noticeToOwner.js';
import { readFileSync } from 'node:fs';
import { bathChoices } from './fixtures.mjs';

const textOf = async bytes => (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true })).text.replace(/\s+/g, ' ');

test('the database records the same Notice to Owner the screen shows', () => {
  const sql = readFileSync(new URL('../database/migrations/supabase-migration-187-estimate-approval.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes(NOTICE_TEXT.replace(/'/g, "''")));
  assert.ok(sql.includes(`'${NOTICE_VERSION}'`));
});

test('approval stages', () => {
  const doc = { priced: true, sent: true, daysLeft: 10, open: true, choices: [], options: [] };
  const job = { estimate_approval_required: true };
  assert.equal(approvalStage({ doc, job }), 'approve');
  assert.equal(approvalStage({ doc, job, approval: {} }), 'approved');
  assert.equal(approvalStage({ doc: { ...doc, daysLeft: -1 }, job }), 'expired');
  assert.equal(approvalStage({ doc: { ...doc, sent: false }, job }), 'unsent');
  assert.equal(approvalStage({ doc: { ...doc, priced: false }, job }), 'unpriced');
  // Sent before approvals existed: the earlier flow.
  assert.equal(approvalStage({ doc, job: {} }), 'contract');
  assert.equal(approvalStage({ doc: { ...doc, options: [{}] }, job: {} }), 'selections');
});

test('an approved estimate shows the recorded scope and price', () => {
  const input = bathChoices();
  const approval = { total: 12750, approved_at: '2026-11-20T12:00:00Z', payment_terms: { kind: 'deposit_percent', deposit_percent: 25 }, record: { scope_items: input.choices[1].scope_items, additional_terms: [] } };
  const later = { ...input.job, scope_items: [{ text: 'Changed afterward' }], contract_finalized_at: '2026-11-21T00:00:00Z' };
  const source = approvedSource(later, approval);
  const doc = buildEstimateDocument({ ...source, settings: input.settings, now: input.now });
  assert.equal(doc.open, false);
  assert.equal(doc.signed, false);
  assert.equal(summarize(doc, {}).total, 12750);
  assert.equal(summarize(doc, {}).deposit, 3187.5);
  assert.ok(!doc.baseLines.some(l => l.text === 'Changed afterward'));
});

test('signed projects hand off to the portal and keep a way to the document', () => {
  assert.equal(safeReturnPath(signedPortalPath('abc-123')), '/customerportal/projects?job=abc-123');
  assert.ok(safeReturnPath(estimateDocumentPath('abc-123')));
  assert.equal(wantsDocument('?view=document'), true);
  assert.equal(wantsDocument(''), false);
});

test('family comments are checked and labelled by us', () => {
  assert.ok(checkFamilyComment({ name: '', message: 'hi', context: { kind: 'line', id: 'a' } }).error);
  assert.ok(checkFamilyComment({ name: 'Jo', message: 'x'.repeat(1001), context: { kind: 'line', id: 'a' } }).error);
  assert.ok(checkFamilyComment({ name: 'Jo', message: 'hi', context: { kind: 'job', id: 'a' } }).error);
  assert.equal(checkFamilyComment({ name: ' Jo ', message: ' hi ', context: { kind: 'choice', id: 'cA' } }).value.name, 'Jo');
  const input = bathChoices();
  const doc = buildEstimateDocument(input);
  assert.match(findItem(doc, 'choice', 'cA'), /^Choice A/);
  assert.equal(findItem(doc, 'line', doc.choices[0].lines[0].id), doc.choices[0].lines[0].text);
  assert.equal(findItem(doc, 'line', 'nope'), null);
  const shown = publicMessage({ id: 1, context_id: 'a', sender: 'customer', message: 'm', customer_email: 'secret@x.com', share_link_id: 'l' });
  assert.ok(!('customer_email' in shown) && !('share_link_id' in shown));
  assert.equal(Object.keys(threadsByItem([{ context_id: 'a', created_at: '2' }, { created_at: '1' }])).length, 1);
});

test('viewing records are limited and summed', () => {
  const clean = cleanEvents([{ event: 'open', session_key: 's', job_id: 'x', viewer: 'customer' }, { event: 'bad' }, { event: 'choice_time', seconds: 99999, item_id: 'c' }]);
  assert.equal(clean.length, 2);
  assert.ok(!('job_id' in clean[0]) && !('viewer' in clean[0]));
  assert.equal(clean[1].seconds, 3600);
  assert.equal(cleanEvents(Array(50).fill({ event: 'open' })).length, 20);
  const s = summarizeEngagement([
    { event: 'open', viewer: 'customer', created_at: '2026-01-02' }, { event: 'open', viewer: 'family', created_at: '2026-01-01' },
    { event: 'choice_time', item_id: 'a', item_label: 'Choice A', seconds: 30 }, { event: 'choice_time', item_id: 'a', item_label: 'Choice A', seconds: 15 },
    { event: 'item_click', item_id: 'l', item_label: 'Tile' },
  ]);
  assert.equal(s.opens, 2);
  assert.equal(s.lastOpened, '2026-01-02');
  assert.equal(s.choices[0].seconds, 45);
  assert.equal(s.clicks[0].count, 1);
});

const job = { id: 'j', project_number: 'MC-2026-0150', customer_name: 'Pat Example', customer_email: 'pat@example.com', billing_address: '1 A St', project_address: '1 A St' };
const invoices = [
  { id: 'i1', description: 'Invoice 1: Deposit', amount: 5000, status: 'paid', paid_at: '2026-11-01' },
  { id: 'i2', description: 'Invoice 2: Balance', amount: 5000, status: 'sent' },
  { id: 'i3', description: 'Unsent', amount: 100, status: 'not_sent' },
];
const payments = [{ id: 'aaaaaaaa-1', invoice_id: 'i1', status: 'succeeded', amount_due: 5000, fee_amount: 149.64, total_charged: 5149.64, payment_method: 'card_online', succeeded_at: '2026-11-01T12:00:00Z' }];
const changeOrders = [
  { id: 'c1', amount: 800, sent_at: 'x', co_signatures: { owner: { signature: 'data:', document_version: 2 } } },
  { id: 'c2', amount: -200, sent_at: 'x', co_date: '2026-11-10', description: 'Remove a niche', co_signatures: {} },
  { id: 'c3', amount: 999, sent_at: 'x', declined_at: 'x', co_signatures: {} },
];

test('project money counts only approved changes and sent invoices', () => {
  assert.deepEqual(projectMoney({ contractPrice: 10000, changeOrders, invoices }), { contract: 10000, approvedChanges: 800, total: 10800, billed: 10000, paid: 5000, balance: 5800 });
});

test('invoice, receipt and change order documents', async () => {
  const due = buildInvoice({ job, invoice: invoices[1], invoices, payments, changeOrders, contractPrice: 10000, settings: {} });
  assert.equal(due.amountDue, 5000);
  assert.equal(due.history.length, 1);
  const waiting = buildInvoice({ job, invoice: invoices[1], invoices, payments: [{ ...payments[0], invoice_id: 'i2', status: 'processing' }], contractPrice: 10000 });
  assert.equal(waiting.amountDue, 0);
  assert.equal(waiting.status, 'processing');
  const invoiceText = await textOf(await renderInvoicePdf(due));
  // Letter spaced headings extract with gaps, so compare without spaces.
  const tight = invoiceText.replace(/ /g, '').toUpperCase();
  for (const word of ['INVOICE', '$5,000', 'PAYMENTHISTORY', 'REMAININGONPROJECT', '$5,800']) assert.ok(tight.includes(word), word);
  const receipt = buildReceipt({ job, payment: payments[0], invoices });
  const receiptText = await textOf(await renderReceiptPdf(receipt));
  assert.match(receiptText, /R-AAAAAAAA/);
  assert.match(receiptText, /\$5,149\.64/);
  const co = buildChangeOrder({ job, changeOrder: changeOrders[1], changeOrders, contractPrice: 10000 });
  assert.equal(co.before, 10800);
  assert.equal(co.after, 10600);
  const coText = await textOf(await renderChangeOrderPdf(co));
  assert.match(coText, /-\$200/);
  assert.match(coText, /\$10,600/);
  for (const text of [invoiceText, receiptText, coText]) assert.doesNotMatch(text, /license|alternate|—|–/i);
});

test('change orders signed on the earlier page keep it', () => {
  assert.equal(isEarlierSignedChange({ co_signatures: { owner: { signature: 'x' } } }), true);
  assert.equal(isEarlierSignedChange(changeOrders[0]), false);
  assert.equal(isEarlierSignedChange(changeOrders[1]), false);
});
