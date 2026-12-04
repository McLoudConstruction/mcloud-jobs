'use client';
// PDF makers are loaded only when asked for.
import { saveBytes } from '../estimate/pdfActions';
import { notify } from '../../lib/dialogs';

const KINDS = { invoice: ['renderInvoicePdf', 'invoicePdfName'], receipt: ['renderReceiptPdf', 'receiptPdfName'], changeOrder: ['renderChangeOrderPdf', 'changeOrderPdfName'] };

// All the pictures together stay small enough to email.
const PHOTO_BUDGET = 2_200_000;

async function shrink(blob, limit) {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  let side = 1400;
  let quality = 0.78;
  for (;;) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const out = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!out) throw new Error('A photo could not be prepared.');
    if (out.size <= limit || side <= 500) return new Uint8Array(await out.arrayBuffer());
    side = Math.round(side * 0.82);
    quality = Math.max(0.55, quality - 0.06);
  }
}

// Fetches the invoice photos for printing. One that will not load stops the PDF:
// proof is never left out without saying so.
async function withPhotos(data) {
  const photos = data.proof?.photos;
  if (!photos?.length) return data;
  const { supabase } = await import('../../lib/supabaseClient');
  const limit = Math.floor(PHOTO_BUDGET / photos.length);
  const ready = [];
  for (const [i, p] of photos.entries()) {
    const { data: blob, error } = await supabase.storage.from(p.bucket).download(p.path);
    if (error) throw new Error(`Photo ${i + 1} did not load: ${error.message}`);
    try { ready.push({ ...p, jpeg: await shrink(blob, limit) }); }
    catch { throw new Error(`Photo ${i + 1} is in a format that cannot be printed. Take it off the invoice or upload it again.`); }
  }
  return { ...data, proof: { ...data.proof, photos: ready } };
}

async function make(kind, input) {
  const data = kind === 'invoice' ? await withPhotos(input) : input;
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
