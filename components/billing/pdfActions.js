'use client';
// PDF makers are loaded only when asked for.
import { saveBytes } from '../estimate/pdfActions';
import { notify } from '../../lib/dialogs';

const KINDS = { invoice: ['renderInvoicePdf', 'invoicePdfName'], receipt: ['renderReceiptPdf', 'receiptPdfName'], changeOrder: ['renderChangeOrderPdf', 'changeOrderPdfName'] };

async function make(kind, data) {
  const lib = await import('../../lib/pdf/billingPdf');
  const [render, name] = KINDS[kind];
  return { bytes: await lib[render](data), name: lib[name](data) };
}

export async function downloadBillingPdf(kind, data) {
  try {
    const { bytes, name } = await make(kind, data);
    saveBytes(bytes, name);
  } catch (err) {
    notify(`The PDF could not be made: ${err.message}`);
  }
}

export async function billingPdfBase64(kind, data) {
  const { bytes } = await make(kind, data);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
