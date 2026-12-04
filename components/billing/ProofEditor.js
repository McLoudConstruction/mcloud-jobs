'use client';
// Staff pick the photos and write what was completed. Nothing here reaches the
// client until the invoice is sent.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { enqueuePhoto, onPhotoSynced, usePhotoQueue } from '../../lib/jobPhotos';
import { useSettings } from '../../lib/useSettings';
import { signPhotos, saveProof } from '../../lib/invoiceProofData';
import { MAX_PROOF_PHOTOS } from '../../lib/invoiceProof';
import { allRows } from '../../lib/estimateBuilderData';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const formFrom = row => ({ completedOn: row?.completed_on || '', summary: row?.summary || '', ids: row?.photo_ids || [] });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const PAGE = 24;

export default function ProofEditor({ jobId, invoiceId, row, commercial, onSaved, onDirty }) {
  const [saved, setSaved] = useState(() => formFrom(row));
  const [form, setForm] = useState(saved);
  const [photos, setPhotos] = useState(null);
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const uploads = useRef(new Set());
  const { settings } = useSettings();
  const queue = usePhotoQueue(jobId);
  const dirty = !same(form, saved);

  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  const load = useCallback(async () => {
    try {
      const list = await allRows(() => supabase.from('job_photos').select('*').eq('job_id', jobId).order('created_at', { ascending: false }).order('id'));
      setPhotos(await signPhotos(list));
    } catch (err) {
      setError(`Photos did not load: ${err.message}`);
      setPhotos([]);
    }
  }, [jobId]);
  useEffect(() => { load(); }, [load]);

  const add = (ids, id) => (ids.includes(id) || ids.length >= MAX_PROOF_PHOTOS ? ids : [...ids, id]);
  // A photo added from here is picked as soon as it has uploaded.
  useEffect(() => onPhotoSynced(item => {
    if (!uploads.current.delete(item.id)) return;
    setForm(f => ({ ...f, ids: add(f.ids, item.id) }));
    load();
  }), [load]);

  async function upload(files) {
    setError('');
    try {
      for (const file of files) {
        uploads.current.add(await enqueuePhoto({ file, jobId, logoUrl: settings?.watermark_logo_url || settings?.logo_url || null, brandName: settings?.company_name || null, takenAt: file.lastModified || Date.now() }));
      }
    } catch (err) {
      setError(`Photo not added: ${err.message}`);
    }
  }

  const toggle = id => setForm(f => ({ ...f, ids: f.ids.includes(id) ? f.ids.filter(x => x !== id) : add(f.ids, id) }));

  async function save() {
    setBusy(true);
    setError('');
    try {
      await saveProof(jobId, invoiceId, { completed_on: form.completedOn || null, summary: form.summary.trim() || null, photo_ids: form.ids });
      setSaved(form);
      await onSaved();
    } catch (err) {
      setError(`Not saved: ${err.message}`);
    }
    setBusy(false);
  }

  // Picked photos come first so they are never hidden further down.
  const ordered = photos ? [...photos.filter(p => saved.ids.includes(p.id)), ...photos.filter(p => !saved.ids.includes(p.id))] : [];

  return (
    <section className="cx-section cx-noprint cx-proof-edit" aria-labelledby="proof-edit-title">
      <h2 id="proof-edit-title">Photos and completed work</h2>
      <p className="cx-muted">
        {commercial ? 'Show what was finished so the client can approve payment. ' : ''}
        The client sees this once the invoice is sent.
      </p>
      <label className="cx-proof-check">
        <input type="checkbox" checked={!!form.completedOn} onChange={e => setForm(f => ({ ...f, completedOn: e.target.checked ? today() : '' }))} />
        <span>This invoice bills completed work</span>
      </label>
      {form.completedOn && (
        <label className="cx-proof-field"><span>Date completed</span>
          <input type="date" value={form.completedOn} max={today()} onChange={e => setForm(f => ({ ...f, completedOn: e.target.value }))} />
        </label>
      )}
      <label className="cx-proof-field"><span>What was completed (the client reads this)</span>
        <textarea rows={3} value={form.summary} onChange={e => setForm(f => ({ ...f, summary: e.target.value }))} />
      </label>
      <div className="cx-proof-bar">
        <span>{form.ids.length} of {MAX_PROOF_PHOTOS} photos picked</span>
        <label className="cx-btn cx-btn-small">Upload photos
          <input type="file" accept="image/*" multiple hidden onChange={e => { upload([...e.target.files]); e.target.value = ''; }} />
        </label>
      </div>
      {queue.pendingCount > 0 && <p role="status" className="cx-muted">Uploading {queue.pendingCount}…</p>}
      {queue.failedCount > 0 && <p role="alert" className="cx-muted">{queue.failedCount} did not upload. <button type="button" className="cx-ask" onClick={queue.retryAll}>Try again</button></p>}
      {!photos && <p role="status" className="cx-muted">Loading photos…</p>}
      {photos && photos.length === 0 && <p className="cx-muted">No photos on this job yet.</p>}
      <div className="cx-proof-grid">
        {ordered.slice(0, shown).map(p => {
          const n = form.ids.indexOf(p.id);
          return (
            <button key={p.id} type="button" className={`cx-proof-pick${n >= 0 ? ' is-on' : ''}`} aria-pressed={n >= 0} onClick={() => toggle(p.id)}>
              <img src={p.thumbUrl} alt={p.caption || 'Job photo'} loading="lazy" />
              {n >= 0 && <b>{n + 1}</b>}
            </button>
          );
        })}
      </div>
      {ordered.length > shown && <button type="button" className="cx-btn cx-btn-small" onClick={() => setShown(s => s + PAGE)}>Show more photos</button>}
      {error && <p role="alert" className="cx-notice cx-notice-warn">{error}</p>}
      <div className="cx-proof-bar">
        <span className="cx-muted" role="status">{dirty ? 'Not saved yet' : 'Saved'}</span>
        <button type="button" className="cx-btn cx-btn-small cx-btn-primary" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : 'Save to invoice'}</button>
      </div>
    </section>
  );
}
