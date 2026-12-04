'use client';
// Walk the job with a phone or tablet: add rooms, type their size, take photos
// and tap price book items. Everything is kept on this device as you go, so a
// weak signal loses nothing. Adding it to the estimate needs a connection.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { loadBuilder, allRows } from '../../lib/estimateBuilderData';
import { builderTargets, editRules } from '../../lib/estimateBuilder';
import { ROOM_NAMES, newDraft, newRoom, roomMeasures, suggestQty, pendingLines, scopeAdditions, pickedCost } from '../../lib/walkthrough';
import { addToEstimate } from '../../lib/walkthroughApply';
import { enqueuePhoto, usePhotoDestination, usePhotoQueue } from '../../lib/jobPhotos';
import { useSettings } from '../../lib/useSettings';
import { useEstimateBuilderSettings } from '../../lib/useEstimateBuilderSettings';
import { jobHref, stepHref, appHref } from '../../lib/links';
import { askConfirm, askText, notify } from '../../lib/dialogs';
import { fmtMoney } from '../../lib/format';
import { CameraIcon } from './icons';

const keyFor = jobId => `mc-walk-${jobId}`;
const readLocal = key => { try { return JSON.parse(window.localStorage.getItem(key)) || null; } catch { return null; } };
const writeLocal = (key, value) => { try { window.localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };

export default function Walkthrough({ jobId, session }) {
  const [job, setJob] = useState(null);
  const [book, setBook] = useState(null);
  const [draft, setDraft] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [search, setSearch] = useState('');
  const [trade, setTrade] = useState('');
  const [targets, setTargets] = useState([]);
  const [targetKey, setTargetKey] = useState('');
  const [stored, setStored] = useState('');
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const draftRef = useRef(null);
  const cloud = useRef(null);
  const unsent = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const key = keyFor(jobId);
  const destination = usePhotoDestination(jobId);
  const queue = usePhotoQueue(jobId);
  const { settings } = useSettings();
  const builder = useEstimateBuilderSettings();

  const pushCloud = useCallback(async () => {
    const value = draftRef.current;
    // Only changes the server has not seen, so an old copy never replaces a newer one.
    if (!unsent.current || !value) return;
    unsent.current = false;
    const { error: saveError } = await supabase.from('job_walkthroughs')
      .upsert({ job_id: jobId, data: value, updated_by: session.user.email, updated_at: new Date().toISOString() }, { onConflict: 'job_id' });
    if (saveError) unsent.current = true;
    setStored(saveError ? 'device' : 'saved');
  }, [jobId, session]);

  const change = useCallback(update => {
    const next = { ...update(draftRef.current), updatedAt: Date.now() };
    draftRef.current = next;
    unsent.current = true;
    setDraft(next);
    setDone(null);
    setStored(writeLocal(key, next) ? 'device' : 'memory');
    clearTimeout(cloud.current);
    cloud.current = setTimeout(pushCloud, 1500);
  }, [key, pushCloud]);

  useEffect(() => {
    let live = true;
    const local = readLocal(key);
    if (local) { draftRef.current = local; setDraft(local); setActiveId(local.rooms[0]?.id || null); }
    const cached = readLocal('mc-walk-book');
    if (cached) setBook(cached);
    (async () => {
      const [jobRes, saved, items] = await Promise.all([
        supabase.from('jobs').select('*').eq('id', jobId).maybeSingle(),
        supabase.from('job_walkthroughs').select('data').eq('job_id', jobId).maybeSingle(),
        allRows(() => supabase.from('price_book_items').select('id, name, cost_type, unit, unit_cost, margin_percent, trade, active').eq('active', true).order('name_key').order('id')).catch(() => null),
      ]);
      if (!live) return;
      if (jobRes.data) { setJob(jobRes.data); writeLocal(`${key}-job`, jobRes.data); } else setJob(readLocal(`${key}-job`));
      if (items) { setBook(items); writeLocal('mc-walk-book', items); } else if (!cached) setBook([]);
      // Whichever copy was changed last wins.
      const remote = saved.data?.data;
      const current = draftRef.current;
      const use = remote?.updatedAt > (current?.updatedAt || 0) ? remote : current || newDraft();
      draftRef.current = use;
      unsent.current = !saved.error && use === current && (current?.updatedAt || 0) > (remote?.updatedAt || 0);
      if (unsent.current) pushCloud();
      setDraft(use);
      setLoaded(true);
      setActiveId(id => id || use.rooms[0]?.id || null);
      try {
        const full = await loadBuilder(jobId);
        if (!live) return;
        const list = builderTargets({ job: full.job, choices: full.choices, groups: full.groups, contractPrice: full.contractPrice, scopes: full.scopes });
        setTargets(list);
        setTargetKey(list[0]?.key || '');
      } catch { /* offline: picked up when adding */ }
    })();
    return () => { live = false; };
  }, [jobId, key, pushCloud]);

  useEffect(() => {
    const set = () => { setOnline(navigator.onLine); if (navigator.onLine) pushCloud(); };
    set();
    window.addEventListener('online', set);
    window.addEventListener('offline', set);
    return () => { window.removeEventListener('online', set); window.removeEventListener('offline', set); clearTimeout(cloud.current); pushCloud(); };
  }, [pushCloud]);

  const room = draft?.rooms.find(r => r.id === activeId) || null;
  const trades = useMemo(() => [...new Set((book || []).map(i => i.trade).filter(Boolean))].sort(), [book]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (book || []).filter(i => (!trade || i.trade === trade) && (!q || i.name.toLowerCase().includes(q)))
      .sort((a, b) => (room?.picks[b.id] ? 1 : 0) - (room?.picks[a.id] ? 1 : 0)).slice(0, 60);
  }, [book, search, trade, room]);

  if (loaded && !job) return <div className="v2-panel v2-error" role="alert">This job could not be opened. Check your connection and try again. <Link className="v2-link" href={appHref('jobs')}>Back to projects</Link></div>;
  if (!draft || !job) return <><div className="v2-skeleton" /><div className="v2-skeleton" /></>;

  const patchRoom = patch => change(d => ({ ...d, rooms: d.rooms.map(r => (r.id === activeId ? { ...r, ...patch } : r)) }));

  async function addRoom(name) {
    const chosen = name || String(await askText('Name of the room or area') || '').trim();
    if (!chosen) return;
    const id = `r${Date.now().toString(36)}`;
    change(d => ({ ...d, rooms: [...d.rooms, newRoom(id, chosen, d.rooms)] }));
    setActiveId(id);
  }

  async function removeRoom() {
    if (!(await askConfirm(`Remove ${room.name} from this walkthrough? Lines already added to the estimate stay there.`))) return;
    change(d => ({ ...d, rooms: d.rooms.filter(r => r.id !== activeId) }));
    setActiveId(draftRef.current.rooms[0]?.id || null);
  }

  function setPick(itemId, qty) {
    const picks = { ...room.picks };
    if (qty === null) delete picks[itemId]; else picks[itemId] = qty;
    patchRoom({ picks });
  }

  async function addPhotos(files) {
    try {
      for (const file of files) {
        const takenAt = Date.now();
        await enqueuePhoto({
          file, jobId, takenAt, destination: destination.resolve(takenAt),
          logoUrl: settings?.logo_url || null, brandName: settings?.company_name || 'McLoud Construction',
          extra: { caption: room.name },
        });
      }
      patchRoom({ photos: (room.photos || 0) + files.length });
    } catch (err) {
      notify(`The photo was not saved: ${err.message}`);
    }
  }

  const pending = book ? pendingLines(draft, book) : { lines: [] };
  const notes = scopeAdditions(draft, []);

  async function apply() {
    setBusy(true); setError('');
    try {
      const data = await loadBuilder(jobId);
      const rules = editRules(data.job);
      if (rules.locked) throw new Error(rules.reason);
      const list = builderTargets({ job: data.job, choices: data.choices, groups: data.groups, contractPrice: data.contractPrice, scopes: data.scopes });
      const target = list.find(t => t.key === targetKey) || (list.length === 1 ? list[0] : null);
      if (!target) throw new Error('Choose which part of the estimate these go on.');
      const fresh = pendingLines(draftRef.current, data.book);
      const scope = scopeAdditions(draftRef.current, target.row.scope_items || []);
      if (!fresh.lines.length && !scope.length) throw new Error('Everything here is already on the estimate.');
      const result = await addToEstimate({
        data, targetKey: target.key, lines: fresh.lines, scope,
        onAdded: () => change(d => ({ ...d, applied: fresh.applied })),
      });
      await pushCloud();
      setJob(j => ({ ...j, stage: j.stage === 'new' ? 'inspected' : j.stage }));
      setDone({ ...result, target: target.label, missing: fresh.missing.length });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const sizes = room && roomMeasures(room);

  return (
    <>
      <div className="v2-head">
        <div>
          <div className="v2-kicker tan">Walkthrough</div>
          <h1 className="v2-title">{job.customer_name || 'Job'}</h1>
          <div className="v2-muted">{job.project_address}</div>
        </div>
        <div className="v2-chips">
          <Link className="v2-btn" href={jobHref(jobId, 'sketch')}>Sketch</Link>
          <Link className="v2-btn" href={jobHref(jobId)}>Back to job</Link>
        </div>
      </div>

      {!online && <div className="v2-note" role="status">Offline. Keep going. Everything is saved on this device.</div>}

      <div className="v2-chips v2-rooms" role="group" aria-label="Rooms">
        {draft.rooms.map(r => <button key={r.id} type="button" className={`v2-chip ${r.id === activeId ? 'active' : ''}`} aria-pressed={r.id === activeId} onClick={() => setActiveId(r.id)}>{r.name} <small>{Object.keys(r.picks).length}</small></button>)}
        <button type="button" className="v2-chip" onClick={() => addRoom('')}>+ Other room</button>
      </div>

      {!room && (
        <div className="v2-panel">
          <h3>Which room first?</h3>
          <div className="v2-chips">{ROOM_NAMES.map(n => <button key={n} type="button" className="v2-btn" onClick={() => addRoom(n)}>{n}</button>)}</div>
        </div>
      )}

      {room && (
        <div className="v2-walk">
          <section className="v2-panel" aria-label={`${room.name} size and notes`}>
            <div className="v2-field-row">
              {[['length', 'Length ft'], ['width', 'Width ft'], ['height', 'Height ft']].map(([k, label]) => (
                <label key={k} className="v2-field"><span>{label}</span><input inputMode="decimal" value={room[k]} onChange={e => patchRoom({ [k]: e.target.value.replace(/[^0-9.]/g, '') })} /></label>
              ))}
            </div>
            {sizes.floor > 0 && <div className="v2-muted">Floor {sizes.floor} sq ft · Walls {sizes.walls} sq ft · Around {sizes.perimeter} ft</div>}
            <label className="v2-btn v2-wide v2-camera">
              <CameraIcon /> Take photos{room.photos ? ` (${room.photos})` : ''}
              <input type="file" accept="image/*" capture="environment" multiple onChange={e => { const files = [...e.target.files]; e.target.value = ''; if (files.length) addPhotos(files); }} />
            </label>
            {queue.pendingCount > 0 && <div className="v2-muted">{queue.pendingCount} {queue.pendingCount === 1 ? 'photo is' : 'photos are'} waiting to upload.</div>}
            {queue.failedCount > 0 && <div className="v2-note">{queue.failedCount} {queue.failedCount === 1 ? 'photo' : 'photos'} did not upload. <button type="button" className="v2-link" onClick={queue.retryAll}>Try again</button></div>}
            <label className="v2-field"><span>What we will do here (goes on the scope, one line each)</span><textarea rows={4} value={room.note} onChange={e => patchRoom({ note: e.target.value })} /></label>
            <button type="button" className="v2-link v2-danger" onClick={removeRoom}>Remove this room</button>
          </section>

          <section className="v2-panel" aria-label="Items">
            <input className="v2-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search the price book" aria-label="Search the price book" />
            {trades.length > 1 && (
              <div className="v2-views">
                <button type="button" className={`v2-chip small ${!trade ? 'active' : ''}`} onClick={() => setTrade('')}>All</button>
                {trades.map(t => <button key={t} type="button" className={`v2-chip small ${trade === t ? 'active' : ''}`} onClick={() => setTrade(t)}>{t}</button>)}
              </div>
            )}
            {book && !book.length && <div className="v2-empty">The price book is empty. <Link className="v2-link" href={appHref('priceBook')}>Add items</Link></div>}
            <div className="v2-tiles">
              {shown.map(item => {
                const qty = room.picks[item.id];
                const picked = qty !== undefined;
                const start = suggestQty(item, room);
                return (
                  <div key={item.id} className={`v2-tile ${picked ? 'on' : ''}`}>
                    <button type="button" aria-pressed={picked} onClick={() => setPick(item.id, picked ? null : start.qty)}>
                      <b>{item.name}</b>
                      <small>{fmtMoney(Number(item.unit_cost))}{item.unit ? ` / ${item.unit}` : ''}</small>
                    </button>
                    {picked && (
                      <label>
                        <span>Qty{start.from && String(qty) === String(start.qty) ? `, ${start.from}` : ''}</span>
                        <input inputMode="decimal" value={qty} aria-label={`Quantity of ${item.name}`} onChange={e => setPick(item.id, e.target.value.replace(/[^0-9.]/g, ''))} />
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
            {book?.length > 0 && !shown.length && <div className="v2-empty">Nothing matches.</div>}
          </section>
        </div>
      )}

      {draft.rooms.length > 0 && (
        <div className="v2-walk-bar">
          <div>
            <b>{pending.lines.length} new {pending.lines.length === 1 ? 'item' : 'items'}</b>
            <small>{fmtMoney(pickedCost(draft, book || []))} cost picked · {stored === 'saved' ? 'Saved' : stored === 'memory' ? 'Not saved on this device' : 'Saved on this device'}</small>
          </div>
          {targets.length > 1 && (
            <select value={targetKey} onChange={e => setTargetKey(e.target.value)} aria-label="Add to">
              {targets.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          )}
          <button type="button" className="v2-btn v2-primary" onClick={apply} disabled={busy || !online || (!pending.lines.length && !notes.length)}>{busy ? 'Adding…' : online ? 'Add to estimate' : 'Needs a connection'}</button>
        </div>
      )}
      {error && <div className="v2-error" role="alert">{error}</div>}
      {done && (
        <div className="v2-panel" role="status">
          <b>Added to {done.target}: {done.added} cost {done.added === 1 ? 'line' : 'lines'}{done.scope ? ` and ${done.scope} scope ${done.scope === 1 ? 'line' : 'lines'}` : ''}.</b>
          <div className="v2-muted">
            {done.price !== null ? `The price is now ${fmtMoney(done.price)}.` : done.priceHeld ? 'The saved price was not changed. Check it on the estimate.' : ''}
            {done.missing ? ` ${done.missing} picked item is no longer in the price book and was skipped.` : ''}
          </div>
          <Link className="v2-btn v2-primary" href={stepHref(job, 'scope', { builder: builder.on })}>Open the estimate</Link>
        </div>
      )}
    </>
  );
}
