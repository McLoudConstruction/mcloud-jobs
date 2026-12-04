// Reads everything one estimate needs and builds the customer document.
// Works with the signed in browser client (row security decides what comes
// back) and with the server client used by share links.
import { buildEstimateDocument } from './estimateDocument.js';
import { readAppSettings } from './appSettings.js';

const SIGNED_SECONDS = 6 * 60 * 60;

async function signAll(client, items) {
  const byBucket = {};
  for (const item of items) if (item.path) (byBucket[item.bucket] = byBucket[item.bucket] || new Set()).add(item.path);
  const signed = {};
  for (const [bucket, paths] of Object.entries(byBucket)) {
    const { data } = await client.storage.from(bucket).createSignedUrls([...paths], SIGNED_SECONDS);
    for (const row of data || []) if (row.signedUrl) signed[`${bucket}/${row.path}`] = row.signedUrl;
  }
  return item => (item.path ? signed[`${item.bucket}/${item.path}`] || null : null);
}

// Photos marked internal are always left out, whoever is asking.
export async function loadLineMedia(client, jobId) {
  const { data: rows, error } = await client.from('estimate_line_media').select('*').eq('job_id', jobId).order('sort_order');
  if (error || !rows?.length) return [];
  const ids = rows.map(r => r.photo_id).filter(Boolean);
  let photos = {};
  if (ids.length) {
    const { data } = await client.from('job_photos').select('*').eq('job_id', jobId).in('id', ids);
    photos = Object.fromEntries((data || []).filter(p => !p.is_internal).map(p => [p.id, p]));
  }
  const wanted = rows.filter(r => !r.photo_id || photos[r.photo_id]).map(r => {
    const p = r.photo_id ? photos[r.photo_id] : null;
    return { row: r, bucket: p?.source_bucket || 'job-photos', path: p ? p.storage_path : r.image_storage_path };
  });
  const urlFor = await signAll(client, wanted);
  return wanted.map(w => ({ line_id: w.row.line_id, kind: w.row.kind, caption: w.row.caption, url: urlFor(w) || w.row.image_url || null })).filter(m => m.url);
}

async function signMaterials(client, rows) {
  const items = rows.map(r => ({ ...r, bucket: 'job-photos', path: r.image_url ? null : r.image_storage_path }));
  const urlFor = await signAll(client, items);
  return items.map(r => ({ description: r.description, url: r.image_url || urlFor(r) })).filter(r => r.url);
}

// job: the job row, already read by the caller. materialRows: description and
// photo only. preparer: { full_name, bio, photo_storage_path } or null.
export async function loadEstimate(client, { job, contractPrice, proposal = null, materialRows = [], preparer = null, now }) {
  const open = !proposal && !job.estimate_groups_submitted_at;
  const [choices, groups, scopes, bundles, settings, media, materials, signOnce] = await Promise.all([
    open && job.estimate_mode === 'multi'
      ? client.from('estimate_scope_options').select('*').eq('job_id', job.id).order('sort_order') : Promise.resolve({ data: [] }),
    open ? client.from('estimate_groups').select('*').eq('job_id', job.id).order('sort_order') : Promise.resolve({ data: [] }),
    open && job.estimate_mode === 'scopes'
      ? client.from('estimate_scopes').select('*').eq('job_id', job.id).order('sort_order') : Promise.resolve({ data: [] }),
    open && job.estimate_mode === 'scopes'
      ? client.from('estimate_bundles').select('*').eq('job_id', job.id).order('sort_order') : Promise.resolve({ data: [] }),
    readAppSettings(client),
    loadLineMedia(client, job.id),
    signMaterials(client, materialRows),
    // Answers false before migration 199 has been run.
    client.rpc('sign_once_enabled').then(r => !r.error && !!r.data, () => false),
  ]);
  const failed = choices.error || groups.error || scopes.error || bundles.error;
  if (failed) throw new Error(failed.message);
  let person = null;
  if (preparer?.full_name) {
    person = { ...preparer };
    if (preparer.photo_storage_path) {
      const { data } = await client.storage.from('staff-photos').createSignedUrl(preparer.photo_storage_path, SIGNED_SECONDS);
      person.photoUrl = data?.signedUrl || null;
    }
  }
  const doc = buildEstimateDocument({
    job, contractPrice, proposal, media, materials, preparer: person,
    choices: choices.data || [], groups: groups.data || [], scopes: scopes.data || [], bundles: bundles.data || [], settings: settings.data || {}, now,
  });
  doc.signFromEstimate = signOnce && !doc.clientContract;
  return doc;
}
