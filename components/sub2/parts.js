'use client';
// Pieces about the physical work, used by more than one screen and open to
// crew logins too: progress, photos, punch items.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { uploadPunchPhotoFile } from '../../lib/punchPhotos';
import { compressImage } from '../../lib/imageCompress';
import { safeFileName } from '../../lib/compliance';
import PhotoLightbox from '../PhotoLightbox';
import { useSub } from './SubShell';
import { Segmented, FileButton, useConfirm } from './ui';

export function Progress({ workOrder }) {
  const { t, reload } = useSub();
  const [value, setValue] = useState(workOrder.field_progress || 'not_started');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setValue(workOrder.field_progress || 'not_started'); }, [workOrder.field_progress, workOrder.id]);

  async function change(next) {
    if (next === value || busy) return;
    const before = value;
    setValue(next);
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc('set_work_order_progress', { target_work_order_id: workOrder.id, progress_in: next });
    setBusy(false);
    if (err) { setValue(before); setError(err.message); return; }
    reload();
  }

  return (
    <>
      <Segmented label={t('whereAt')} value={value} onChange={change} disabled={busy}
        options={['not_started', 'in_progress', 'completed'].map(v => ({ value: v, label: t(`progress_${v}`) }))} />
      {error && <p className="sb-error" role="alert">{error}</p>}
    </>
  );
}

async function signed(bucket, list) {
  return Promise.all(list.map(async p => {
    const { data } = await supabase.storage.from(bucket).createSignedUrl(p.storage_path, 3600);
    return { ...p, url: data?.signedUrl || null };
  }));
}

function Grid({ photos, onRemove }) {
  const { t } = useSub();
  const [index, setIndex] = useState(null);
  const urls = photos.filter(p => p.url).map(p => p.url);
  if (!photos.length) return null;
  return (
    <>
      <div className="sb-photos">
        {photos.map((p, i) => (
          <div key={p.id} className="sb-photo">
            {p.url && <button type="button" className="view" onClick={() => setIndex(urls.indexOf(p.url))} aria-label={`${t('photos')} ${i + 1}`}><img src={p.url} alt="" loading="lazy" /></button>}
            {onRemove && <button type="button" className="x" onClick={() => onRemove(p)} aria-label={t('remove')}>×</button>}
          </div>
        ))}
      </div>
      {index !== null && <PhotoLightbox photos={urls} index={index} onClose={() => setIndex(null)} onNavigate={setIndex} />}
    </>
  );
}

export { Grid as PhotoGrid };

export function WorkPhotos({ workOrderId, canAdd, primary }) {
  const { t } = useSub();
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, confirmNode] = useConfirm(t);

  const load = useCallback(async () => {
    const { data } = await supabase.from('work_order_photos').select('*').eq('work_order_id', workOrderId).order('created_at', { ascending: false });
    setPhotos(await signed('subcontractor-docs', data || []));
  }, [workOrderId]);
  useEffect(() => { load(); }, [load]);

  async function add(files) {
    setBusy(true);
    setError('');
    try {
      for (const file of files) {
        // A phone photo is far bigger than needed. Keep the original if it cannot be resized.
        const small = await compressImage(file).catch(() => file);
        const name = safeFileName(file.name || 'photo.jpg');
        const path = `progress-photos/${workOrderId}/${Date.now()}-${small === file ? name : name.replace(/\.[^.]+$/, '') + '.jpg'}`;
        const { error: upErr } = await supabase.storage.from('subcontractor-docs').upload(path, small, { contentType: small.type || file.type || 'image/jpeg' });
        if (upErr) throw upErr;
        const { error: rpcErr } = await supabase.rpc('add_work_order_photo', { target_work_order_id: workOrderId, storage_path_in: path, caption_in: null });
        if (rpcErr) { await supabase.storage.from('subcontractor-docs').remove([path]); throw rpcErr; }
        const { data: row } = await supabase.from('work_order_photos').select('id').eq('work_order_id', workOrderId).eq('storage_path', path).maybeSingle();
        // Files it on the job's own photo tab for staff. Not worth failing the upload over.
        if (row?.id) await supabase.rpc('mirror_work_order_photo_to_job_photos', { work_order_photo_id_in: row.id });
      }
    } catch (err) {
      setError(`${t('uploadFailed')} ${err.message || ''}`);
    }
    setBusy(false);
    load();
  }

  async function remove(photo) {
    if (!(await confirm(t('removePhoto'), t('remove')))) return;
    const { error: err } = await supabase.rpc('remove_work_order_photo', { target_photo_id: photo.id });
    if (err) { setError(err.message); return; }
    await supabase.storage.from('subcontractor-docs').remove([photo.storage_path]);
    load();
  }

  return (
    <>
      <Grid photos={photos} onRemove={canAdd ? remove : null} />
      {canAdd && (
        <div className="sb-actions">
          <FileButton className={`sb-btn${primary ? ' primary big' : ''}`} accept="image/*" multiple disabled={busy} onFiles={add}>{busy ? t('uploading') : t('addPhotos')}</FileButton>
          <span className="sb-muted sb-small">{t('photosSub')}</span>
        </div>
      )}
      {error && <p className="sb-error" role="alert">{error}</p>}
      {confirmNode}
    </>
  );
}

export function PunchDetail({ item }) {
  const { t, reload } = useSub();
  const [photos, setPhotos] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const closed = ['verified', 'declined'].includes(item.status);
  const open = ['open', 'in_progress'].includes(item.status);

  const load = useCallback(async () => {
    const { data } = await supabase.from('punch_photos').select('*').eq('item_id', item.id).order('created_at');
    setPhotos(await signed('punch-photos', data || []));
  }, [item.id]);
  useEffect(() => { load(); }, [load]);

  async function add(files) {
    setBusy(true);
    setError('');
    try { for (const f of files) await uploadPunchPhotoFile(item, f); }
    catch (err) { setError(`${t('uploadFailed')} ${err.message || ''}`); }
    setBusy(false);
    load();
  }

  async function update(status) {
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc('sub_update_punch_item', { target_item_id: item.id, status_in: status, note_in: note.trim() || null });
    setBusy(false);
    if (err) { setError(err.message); return; }
    setNote('');
    reload();
  }

  return (
    <div style={{ paddingBottom: 16 }}>
      {item.description && <p className="sb-pre">{item.description}</p>}
      {item.location && <p className="sb-muted">{t('location')}: {item.location}</p>}
      {item.resolution_note && <p><strong>{t('yourNote')}:</strong> {item.resolution_note}</p>}
      <Grid photos={photos} />
      {!closed && <div className="sb-actions"><FileButton className="sb-btn small" accept="image/*" multiple disabled={busy} onFiles={add}>{busy ? t('uploading') : t('addPhoto')}</FileButton></div>}
      {open && (
        <>
          <label htmlFor={`note-${item.id}`}>{t('doneNote')}</label>
          <textarea id={`note-${item.id}`} value={note} onChange={e => setNote(e.target.value)} />
          <div className="sb-actions">
            <button type="button" className="sb-btn primary" disabled={busy || !note.trim()} onClick={() => update('resolved')}>{t('markDone')}</button>
            {item.status === 'open' && <button type="button" className="sb-btn" disabled={busy} onClick={() => update('in_progress')}>{t('startIt')}</button>}
          </div>
        </>
      )}
      {error && <p className="sb-error" role="alert">{error}</p>}
    </div>
  );
}
