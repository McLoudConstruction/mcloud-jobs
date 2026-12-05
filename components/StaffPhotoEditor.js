'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import StaffAvatar from './StaffAvatar';
import { askConfirm } from '../lib/dialogs';

const OUTPUT = 600; // square pixels saved
const VIEW = 260; // square pixels shown while cropping
const MAX_SOURCE_MB = 15;

// The signed-in person's photo and short bio. Both appear on estimates they
// prepare. The crop is square; the saved file is a small JPEG.
export default function StaffPhotoEditor({ userId, name, email, onSaved }) {
  const [path, setPath] = useState(null);
  const [bio, setBio] = useState('');
  const [savedBio, setSavedBio] = useState('');
  const [source, setSource] = useState(null); // { img, url }
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const drag = useRef(null);
  const canvas = useRef(null);
  const fileInput = useRef(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error: err } = await supabase.from('staff_users').select('photo_storage_path, bio').eq('id', userId).maybeSingle();
    if (err) { setError(/photo_storage_path|bio/.test(err.message) ? 'Run migration 183 in Supabase to add photos and bios.' : err.message); return; }
    setPath(data?.photo_storage_path || null);
    setBio(data?.bio || '');
    setSavedBio(data?.bio || '');
  }, [userId]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => () => { if (source) URL.revokeObjectURL(source.url); }, [source]);

  // Draws the crop exactly as it will be saved, at whatever size is asked.
  const paint = useCallback((ctx, size) => {
    const { img } = source;
    const scale = (size / Math.min(img.naturalWidth, img.naturalHeight)) * zoom;
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    const k = size / VIEW;
    const limitX = (w - size) / 2;
    const limitY = (h - size) / 2;
    const dx = Math.max(-limitX, Math.min(limitX, offset.x * k));
    const dy = Math.max(-limitY, Math.min(limitY, offset.y * k));
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (size - w) / 2 + dx, (size - h) / 2 + dy, w, h);
  }, [source, zoom, offset]);

  useEffect(() => {
    if (source && canvas.current) paint(canvas.current.getContext('2d'), VIEW);
  }, [source, paint]);

  function choose(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    setError(''); setMsg('');
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Choose a picture file.'); return; }
    if (file.size > MAX_SOURCE_MB * 1024 * 1024) { setError(`That picture is over ${MAX_SOURCE_MB} MB. Choose a smaller one.`); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { setZoom(1); setOffset({ x: 0, y: 0 }); setSource({ img, url }); };
    img.onerror = () => { URL.revokeObjectURL(url); setError('That picture could not be opened. Try a JPG or PNG.'); };
    img.src = url;
  }

  async function saveProfile(nextPath, nextBio) {
    const { error: err } = await supabase.rpc('update_my_staff_profile', { new_photo_path: nextPath, new_bio: nextBio });
    if (err) throw err;
  }

  async function savePhoto() {
    setBusy(true); setError('');
    try {
      const out = document.createElement('canvas');
      out.width = OUTPUT; out.height = OUTPUT;
      paint(out.getContext('2d'), OUTPUT);
      const blob = await new Promise(resolve => out.toBlob(resolve, 'image/jpeg', 0.86));
      if (!blob) throw new Error('The picture could not be prepared.');
      const next = `${userId}/${Date.now()}.jpg`;
      const { error: upErr } = await supabase.storage.from('staff-photos').upload(next, blob, { contentType: 'image/jpeg' });
      if (upErr) throw upErr;
      await saveProfile(next, savedBio);
      if (path) await supabase.storage.from('staff-photos').remove([path]);
      setPath(next);
      setSource(null);
      setMsg('Photo saved.');
      onSaved?.();
    } catch (err) {
      setError(err.message || 'Could not save the photo.');
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto() {
    if (!(await askConfirm('Remove your photo? Your initials will show instead.'))) return;
    setBusy(true); setError('');
    try {
      await saveProfile(null, savedBio);
      if (path) await supabase.storage.from('staff-photos').remove([path]);
      setPath(null);
      setMsg('Photo removed.');
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveBio() {
    setBusy(true); setError('');
    try {
      await saveProfile(path, bio);
      setSavedBio(bio);
      setMsg('Bio saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="set-sub">
      <h4>Photo and bio</h4>
      <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginBottom: 12 }}>Customers see these on estimates you prepare.</div>
      {!source ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <StaffAvatar name={name} email={email} photoPath={path} size={72} />
          <button type="button" className="btn btn-sm" onClick={() => fileInput.current?.click()} disabled={busy}>{path ? 'Replace photo' : 'Upload photo'}</button>
          {path && <button type="button" className="btn btn-sm" onClick={removePhoto} disabled={busy}>Remove</button>}
        </div>
      ) : (
        <div>
          <canvas
            ref={canvas} width={VIEW} height={VIEW}
            aria-label="Drag to position your photo"
            style={{ width: VIEW, maxWidth: '100%', aspectRatio: '1', borderRadius: '50%', touchAction: 'none', cursor: 'grab', display: 'block' }}
            onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX - offset.x, y: e.clientY - offset.y }; }}
            onPointerMove={e => { if (drag.current) setOffset({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y }); }}
            onPointerUp={() => { drag.current = null; }}
            onPointerCancel={() => { drag.current = null; }}
          />
          <label style={{ marginTop: 10 }}>Zoom</label>
          <input type="range" min="1" max="4" step="0.05" value={zoom} onChange={e => setZoom(Number(e.target.value))} style={{ maxWidth: VIEW }} />
          <div className="section-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={savePhoto} disabled={busy}>{busy ? 'Saving…' : 'Save photo'}</button>
            <button type="button" className="btn btn-sm" onClick={() => setSource(null)} disabled={busy}>Cancel</button>
          </div>
        </div>
      )}
      <input ref={fileInput} type="file" accept="image/*" onChange={choose} style={{ display: 'none' }} />
      <label style={{ marginTop: 16 }}>Short bio</label>
      <textarea rows={3} maxLength={400} value={bio} onChange={e => setBio(e.target.value)} placeholder="One or two sentences about you and your work." />
      <div className="section-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={saveBio} disabled={busy || bio === savedBio}>Save bio</button>
        {msg && <span className="saved-flash">{msg}</span>}
      </div>
      {error && <div className="error-text" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  );
}
