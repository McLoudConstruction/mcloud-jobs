// The address of a photo on an invoice, and the check behind it. Pure apart
// from the database client handed in.
import { SITE_URL } from './brand/email.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKETS = ['job-photos', 'subcontractor-docs'];

export const invoicePhotoUrl = (proofId, photoId) => `${SITE_URL}/invoice-photo/${proofId}/${photoId}`;

// Only a photo that is on that invoice, and belongs to the same job.
export async function findInvoicePhoto(db, proofId, photoId) {
  if (!UUID.test(proofId || '') || !UUID.test(photoId || '')) return null;
  const { data: proof, error } = await db.from('invoice_proofs').select('job_id, photo_ids').eq('id', proofId).maybeSingle();
  if (error) throw error;
  if (!proof?.photo_ids?.includes(photoId.toLowerCase())) return null;
  const { data: photo, error: photoError } = await db.from('job_photos').select('storage_path, source_bucket')
    .eq('id', photoId).eq('job_id', proof.job_id).maybeSingle();
  if (photoError) throw photoError;
  const bucket = photo?.source_bucket || 'job-photos';
  return photo && BUCKETS.includes(bucket) ? { bucket, path: photo.storage_path } : null;
}
