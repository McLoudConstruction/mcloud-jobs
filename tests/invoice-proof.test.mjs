import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProof, paymentCall } from '../lib/invoiceProof.js';
import { buildInvoice, formatMoney } from '../lib/billing.js';
import { buildDocEmail } from '../lib/emailTemplates.js';
import { renderInvoicePdf } from '../lib/pdf/billingPdf.js';
import { findInvoicePhoto } from '../lib/invoicePhotoLink.js';
import { PDFDocument } from 'pdf-lib';

const photos = [{ id: 'b', storage_path: 'j/b.jpg', created_at: '2026-12-04T01:00:00Z' }, { id: 'a', storage_path: 'j/a.jpg', caption: 'Lobby', created_at: '2026-12-03T18:00:00Z' }];
const row = { completed_on: '2026-12-03', summary: 'Lobby floor replaced.', photo_ids: ['a', 'gone', 'b'] };
const job = { project_type: 'commercial', project_number: 'MC-1', customer_name: 'Acme' };
const invoice = { id: 'i', amount: 1200, status: 'sent', description: 'Invoice 1' };

test('proof keeps the picked order and skips photos that cannot be seen', () => {
  const proof = buildProof(row, photos);
  assert.deepEqual(proof.photos.map(p => p.id), ['a', 'b']);
  assert.equal(proof.completed, true);
  assert.equal(buildProof({ photo_ids: [] }, []), null);
  assert.equal(buildProof(null), null);
});

test('payment is asked for only on completed commercial work still owed', () => {
  const data = buildInvoice({ job, invoice, proof: { row, photos } });
  assert.match(paymentCall(data, formatMoney), /completed on .*\$1,200 is now due/);
  assert.equal(paymentCall(buildInvoice({ job, invoice: { ...invoice, status: 'paid' }, proof: { row, photos } }), formatMoney), '');
  assert.equal(paymentCall(buildInvoice({ job: { ...job, project_type: 'residential' }, invoice, proof: { row, photos } }), formatMoney), '');
  assert.equal(paymentCall(buildInvoice({ job, invoice }), formatMoney), '');
});

test('the email for finished commercial work says what is due, with no dashes', () => {
  const mail = buildDocEmail({ customerName: 'Pat', docType: 'invoice', completion: { label: 'Invoice 1', amount: 1200, due: true, commercial: true, photos: 2, attached: true } });
  assert.match(mail.text, /Photos of the work are in the attached invoice/);
  assert.match(mail.text, /Payment of \$1,200 is now due/);
  assert.doesNotMatch(mail.subject, /[–—]/);
  assert.match(buildDocEmail({ customerName: 'Pat', docType: 'invoice' }).text, /new invoice/);
});

test('the invoice PDF prints the photos', async () => {
  const { readFileSync } = await import('node:fs');
  const jpeg = new Uint8Array(readFileSync(new URL('./fixtures-photo.jpg', import.meta.url)));
  const data = buildInvoice({ job, invoice, proof: { row, photos } });
  const plain = await renderInvoicePdf(data);
  const withPhotos = await renderInvoicePdf({ ...data, proof: { ...data.proof, photos: data.proof.photos.map(p => ({ ...p, jpeg })) } });
  assert.ok(withPhotos.length > plain.length);
});

const PROOF = '11111111-1111-4111-8111-111111111111';
const PHOTO = '22222222-2222-4222-8222-222222222222';

test('printed photos link to our own address', async () => {
  const { readFileSync } = await import('node:fs');
  const jpeg = new Uint8Array(readFileSync(new URL('./fixtures-photo.jpg', import.meta.url)));
  const data = buildInvoice({ job, invoice, proof: { row: { ...row, id: PROOF }, photos } });
  assert.equal(data.proof.photos[0].link, `https://jobs.mcloudconstruction.com/invoice-photo/${PROOF}/a`);
  const bytes = await renderInvoicePdf({ ...data, proof: { ...data.proof, photos: data.proof.photos.map(p => ({ ...p, jpeg })) } });
  const pdf = await PDFDocument.load(bytes);
  const links = pdf.getPages().reduce((n, page) => n + (page.node.Annots()?.size() || 0), 0);
  assert.equal(links, 2);
});

test('a photo link opens only a photo that is on that invoice', async () => {
  const db = tables => ({ from: name => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: tables[name], error: null }) }; return q; } });
  const tables = { invoice_proofs: { job_id: 'j', photo_ids: [PHOTO] }, job_photos: { storage_path: 'j/p.jpg', source_bucket: 'job-photos' } };
  assert.deepEqual(await findInvoicePhoto(db(tables), PROOF, PHOTO), { bucket: 'job-photos', path: 'j/p.jpg' });
  assert.equal(await findInvoicePhoto(db(tables), PROOF, PROOF), null);
  assert.equal(await findInvoicePhoto(db({ ...tables, invoice_proofs: null }), PROOF, PHOTO), null);
  assert.equal(await findInvoicePhoto(db(tables), 'nope', PHOTO), null);
  assert.equal(await findInvoicePhoto(db({ ...tables, job_photos: { storage_path: 'x', source_bucket: 'private' } }), PROOF, PHOTO), null);
});
