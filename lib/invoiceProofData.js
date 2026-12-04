'use client';
import { supabase } from './supabaseClient';

const scoped = (query, invoiceId) => (invoiceId ? query.eq('invoice_id', invoiceId) : query.is('invoice_id', null));
const missingTable = error => error?.code === '42P01' || error?.code === 'PGRST205';

// Adds short lived addresses to photo rows. Sub photos live in their own bucket.
export async function signPhotos(photos) {
  const byBucket = new Map();
  for (const p of photos) {
    const bucket = p.source_bucket || 'job-photos';
    byBucket.set(bucket, [...(byBucket.get(bucket) || []), p.storage_path, ...(p.thumb_path ? [p.thumb_path] : [])]);
  }
  const urls = new Map();
  for (const [bucket, paths] of byBucket) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
    if (error) throw error;
    for (const row of data || []) if (row.signedUrl) urls.set(`${bucket}|${row.path}`, row.signedUrl);
  }
  return photos.map(p => {
    const bucket = p.source_bucket || 'job-photos';
    const url = urls.get(`${bucket}|${p.storage_path}`) || '';
    return { ...p, url, thumbUrl: urls.get(`${bucket}|${p.thumb_path}`) || url };
  });
}

// available is false until migration 224 has been run.
export async function loadProof(jobId, invoiceId) {
  const { data: row, error } = await scoped(supabase.from('invoice_proofs').select('*').eq('job_id', jobId), invoiceId).maybeSingle();
  if (error) {
    if (missingTable(error)) return { available: false, row: null, photos: [], error: '' };
    return { available: true, row: null, photos: [], error: error.message };
  }
  if (!row?.photo_ids?.length) return { available: true, row, photos: [], error: '' };
  const { data, error: photoError } = await supabase.from('job_photos').select('*').in('id', row.photo_ids);
  if (photoError) return { available: true, row, photos: [], error: photoError.message };
  try {
    return { available: true, row, photos: await signPhotos(data || []), error: '' };
  } catch (err) {
    return { available: true, row, photos: [], error: err.message };
  }
}

export async function saveProof(jobId, invoiceId, values) {
  const patch = { ...values, updated_at: new Date().toISOString() };
  const updated = await scoped(supabase.from('invoice_proofs').update(patch).eq('job_id', jobId), invoiceId).select('id');
  if (updated.error) throw updated.error;
  if (updated.data?.length) return;
  const { error } = await supabase.from('invoice_proofs').insert({ ...patch, job_id: jobId, invoice_id: invoiceId });
  if (error) throw error;
}
