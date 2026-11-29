'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import PopupModal from './PopupModal';
import { tagPhoto, removeMedia, uploadLinePhoto, withMediaUrls, saveLineMarkup, signPaths } from '../lib/lineMedia';
import PhotoMarkupEditor from './PhotoMarkupEditor';

// Pick this project's photos for one scope line. Tap to tag, tap again to
// remove. Only photos from this project are offered, so a customer never sees
// someone else's home.
export default function PhotoTagger({ open, onClose, jobId, sourceKind, sourceId, line, media }) {
  const [photos, setPhotos] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(30);
  const [marking, setMarking] = useState(null); // { source, mediaId, url }

  useEffect(() => {
    if (!open) return;
    let live = true;
    (async () => {
      const { data, error: err } = await supabase.from('job_photos').select('*').eq('job_id', jobId).order('created_at', { ascending: false }).limit(limit);
      if (err) { setError(err.message); return; }
      const byId = Object.fromEntries((data || []).map(p => [p.id, p]));
      const withUrls = await withMediaUrls((data || []).map(p => ({ id: p.id, photo_id: p.id })), byId);
      if (live) setPhotos(withUrls);
    })();
    return () => { live = false; };
  }, [open, jobId, limit, media]);

  if (!open || !line) return null;
  const tagged = Object.fromEntries(media.filter(m => m.line_id === line.id && m.photo_id).map(m => [m.photo_id, m.id]));
  const target = { jobId, sourceKind, sourceId, lineId: line.id };

  async function run(key, fn) {
    setBusy(key); setError('');
    try { await fn(); } catch (err) {
      setError(/estimate_line_media/.test(err.message || '') ? 'Run migration 184 in Supabase to tag photos.' : err.message);
    } finally { setBusy(''); }
  }

  async function startMarkup(mediaId, photoId) {
    setError('');
    const { data: source, error: err } = await supabase.from('job_photos').select('*').eq('id', photoId).maybeSingle();
    if (err || !source) { setError(err?.message || 'That photo could not be opened.'); return; }
    const urls = await signPaths([source.storage_path], source.source_bucket || 'job-photos');
    const url = urls[source.storage_path];
    if (!url) { setError('That photo could not be opened.'); return; }
    setMarking({ source, mediaId, url });
  }
  const taggedPhotos = media.filter(m => m.line_id === line.id && m.photo_id && m.url);

  return (
    <>
    <PopupModal open={open} onClose={onClose} maxWidth={640}>
      <h3 style={{ marginTop: 0 }}>Before photos</h3>
      <div style={{ fontSize: 12.5, color: 'var(--ink-soft)', marginBottom: 10 }}>
        {line.text ? `For: ${line.text}. ` : ''}A tagged photo is shared with this customer and appears on the estimate.
      </div>
      <label className="btn btn-sm" style={{ display: 'inline-block', marginBottom: 12 }}>
        {busy === 'upload' ? 'Uploading…' : 'Take or upload a photo'}
        <input type="file" accept="image/*" style={{ display: 'none' }} disabled={!!busy}
          onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) run('upload', () => uploadLinePhoto({ ...target, file })); }} />
      </label>
      {error && <div className="error-text" style={{ marginBottom: 8 }}>{error}</div>}
      {taggedPhotos.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>On this line</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {taggedPhotos.map(m => (
              <div key={m.id} style={{ width: 96, textAlign: 'center' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url} alt="Tagged photo" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 6, display: 'block', marginBottom: 4 }} />
                <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => startMarkup(m.id, m.photo_id)}>Mark up</button>
              </div>
            ))}
          </div>
        </div>
      )}
      {photos === null && <div className="empty-state">Loading photos…</div>}
      {photos?.length === 0 && <div className="empty-state">No photos on this project yet.</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8 }}>
        {(photos || []).map(p => {
          const on = !!tagged[p.photo_id];
          return (
            <button key={p.photo_id} type="button" aria-pressed={on} disabled={!!busy}
              onClick={() => run(p.photo_id, () => (on ? removeMedia(tagged[p.photo_id]) : tagPhoto({ ...target, photoId: p.photo_id })))}
              style={{ position: 'relative', padding: 0, border: on ? '3px solid #9b773d' : '3px solid transparent', borderRadius: 6, background: 'var(--panel)', cursor: 'pointer', aspectRatio: '1', overflow: 'hidden' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.url && <img src={p.url} alt={on ? 'Tagged photo' : 'Project photo'} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
              {on && <span style={{ position: 'absolute', top: 4, right: 4, background: '#9b773d', color: '#fff', borderRadius: 10, fontSize: 11, padding: '1px 7px' }}>✓</span>}
            </button>
          );
        })}
      </div>
      <div className="section-actions">
        {photos && photos.length >= limit && <button type="button" className="btn btn-sm" onClick={() => setLimit(l => l + 30)}>Show older photos</button>}
        <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>Done</button>
      </div>
    </PopupModal>
    {marking && (
      <PhotoMarkupEditor
        key={marking.mediaId}
        imageUrl={marking.url}
        onClose={() => setMarking(null)}
        onSave={blob => {
          const { source, mediaId } = marking;
          setMarking(null);
          run(mediaId, () => saveLineMarkup({ ...target, blob, source, mediaId }));
        }}
        onTop
      />
    )}
    </>
  );
}
