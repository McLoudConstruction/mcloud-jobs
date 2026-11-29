'use client';
// Photos and swatches tagged to scope lines.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import { makeThumbnail } from './jobPhotos';

export async function signPaths(paths, bucket = 'job-photos') {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return {};
  const { data } = await supabase.storage.from(bucket).createSignedUrls(unique, 3600);
  return Object.fromEntries((data || []).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
}

// Adds a "url" to each media row. photos: job_photos rows by id.
export async function withMediaUrls(rows, photos) {
  const byBucket = {};
  for (const r of rows) {
    const p = r.photo_id ? photos[r.photo_id] : null;
    const bucket = p?.source_bucket || 'job-photos';
    const path = p ? p.thumb_path || p.storage_path : r.image_storage_path;
    if (path) (byBucket[bucket] = byBucket[bucket] || []).push(path);
  }
  const signed = {};
  for (const [bucket, paths] of Object.entries(byBucket)) signed[bucket] = await signPaths(paths, bucket);
  return rows.map(r => {
    const p = r.photo_id ? photos[r.photo_id] : null;
    const bucket = p?.source_bucket || 'job-photos';
    const path = p ? p.thumb_path || p.storage_path : r.image_storage_path;
    return { ...r, url: path ? signed[bucket]?.[path] || null : r.image_url || null };
  });
}

const listeners = new Set();
const changed = () => listeners.forEach(fn => fn());

export function useLineMedia(jobId) {
  const [media, setMedia] = useState([]);
  const [unavailable, setUnavailable] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('estimate_line_media').select('*').eq('job_id', jobId).order('sort_order').order('created_at');
    if (error) { setUnavailable(true); return; }
    const ids = (data || []).map(r => r.photo_id).filter(Boolean);
    let photos = {};
    if (ids.length) {
      const { data: p } = await supabase.from('job_photos').select('*').in('id', ids);
      photos = Object.fromEntries((p || []).map(x => [x.id, x]));
    }
    setMedia(await withMediaUrls(data || [], photos));
  }, [jobId]);

  useEffect(() => {
    load();
    listeners.add(load);
    return () => { listeners.delete(load); };
  }, [load]);

  return { media, unavailable };
}

export async function tagPhoto({ jobId, sourceKind, sourceId, lineId, photoId }) {
  const { error } = await supabase.from('estimate_line_media').insert({ job_id: jobId, source_kind: sourceKind, source_id: sourceId, line_id: lineId, photo_id: photoId });
  if (error && error.code !== '23505') throw error;
  changed();
}

export async function removeMedia(id) {
  const { error } = await supabase.from('estimate_line_media').delete().eq('id', id);
  if (error) throw error;
  changed();
}

async function putJobImage(jobId, file, folder) {
  const id = crypto.randomUUID();
  // Shrinks a phone photo to a sensible size before it is stored.
  const full = await makeThumbnail(file, 1600, 0.85).catch(() => file);
  const path = folder ? `${jobId}/${folder}/${id}.jpg` : `${jobId}/${id}.jpg`;
  const { error } = await supabase.storage.from('job-photos').upload(path, full, { contentType: 'image/jpeg' });
  if (error) throw error;
  return { id, path, full };
}

// A new "before" photo taken from the estimate builder.
export async function uploadLinePhoto({ file, ...line }) {
  const { id, path, full } = await putJobImage(line.jobId, file);
  let thumbPath = null;
  try {
    const t = `${line.jobId}/thumbs/${id}.jpg`;
    const r = await supabase.storage.from('job-photos').upload(t, await makeThumbnail(full), { contentType: 'image/jpeg' });
    if (!r.error) thumbPath = t;
  } catch { /* the full photo is used when there is no thumbnail */ }
  const { data: { session } } = await supabase.auth.getSession();
  const row = { id, job_id: line.jobId, storage_path: path, created_by_email: session?.user?.email || null };
  const { error } = await supabase.from('job_photos').insert(thumbPath ? { ...row, thumb_path: thumbPath } : row);
  if (error) throw error;
  await tagPhoto({ ...line, photoId: id });
}

export async function uploadSwatch({ file, jobId, sourceKind, sourceId, lineId, caption }) {
  const { path } = await putJobImage(jobId, file, 'swatches');
  const { error } = await supabase.from('estimate_line_media').insert({ job_id: jobId, source_kind: sourceKind, source_id: sourceId, line_id: lineId, image_storage_path: path, kind: 'swatch', caption: caption || null });
  if (error) throw error;
  changed();
}

// Saves a marked up copy and shows it on the line in place of the original.
// The original photo is kept on the project.
export async function saveLineMarkup({ blob, source, mediaId, ...line }) {
  const { id, path } = await putJobImage(line.jobId, blob);
  const { data: { session } } = await supabase.auth.getSession();
  const row = {
    id, job_id: line.jobId, update_id: source.update_id || null, storage_path: path,
    folder: source.folder || null, derived_from_photo_id: source.id,
    created_by_email: session?.user?.email || null,
  };
  let thumbPath = null;
  try {
    const t = `${line.jobId}/thumbs/${id}.jpg`;
    const r = await supabase.storage.from('job-photos').upload(t, await makeThumbnail(blob), { contentType: 'image/jpeg' });
    if (!r.error) thumbPath = t;
  } catch { /* the full photo is used when there is no thumbnail */ }
  const { error } = await supabase.from('job_photos').insert(thumbPath ? { ...row, thumb_path: thumbPath } : row);
  if (error) throw error;
  await tagPhoto({ ...line, photoId: id });
  await removeMedia(mediaId);
}
