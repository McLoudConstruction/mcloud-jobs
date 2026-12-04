// Photos and the completed work note on an invoice. Pure.
import { longDate } from './estimateModel.js';
import { invoicePhotoUrl } from './invoicePhotoLink.js';

export const MAX_PROOF_PHOTOS = 20;
const text = v => String(v ?? '').trim();

// row: the invoice_proofs row. photos: job_photos rows the viewer can see.
export function buildProof(row, photos = []) {
  if (!row) return null;
  const byId = new Map(photos.map(p => [p.id, p]));
  const chosen = (row.photo_ids || []).map(id => byId.get(id)).filter(Boolean).map(p => ({
    id: p.id, link: row.id ? invoicePhotoUrl(row.id, p.id) : '', caption: text(p.caption), bucket: p.source_bucket || 'job-photos',
    path: p.storage_path, thumbPath: p.thumb_path || null, url: p.url || '', thumbUrl: p.thumbUrl || p.url || '',
    dateLabel: p.created_at ? longDate(localDay(p.created_at)) : '',
  }));
  const completed = !!row.completed_on;
  const summary = text(row.summary);
  if (!completed && !summary && !chosen.length) return null;
  return { completed, completedLabel: completed ? longDate(String(row.completed_on).slice(0, 10)) : '', summary, photos: chosen };
}

function localDay(value) {
  return new Date(value).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
}

export const proofHeading = proof => (proof.completed ? 'Work completed' : 'Photos');

// The line that asks for payment. Only on a commercial invoice for completed work
// that still has money due.
export function paymentCall(data, money) {
  if (!data.commercial || !data.proof?.completed || data.status !== 'due' || !(data.amountDue > 0)) return '';
  return `The work billed here was completed on ${data.proof.completedLabel}. Payment of ${money(data.amountDue)} is now due.`;
}
