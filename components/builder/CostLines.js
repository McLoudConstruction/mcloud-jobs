'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import ShowerCalc from './ShowerCalc';
import MathInput from '../MathInput';
import { wasteOf, measuredQty, quantityPatch, wastePatch, dropWaste } from '../../lib/waste';
import MaterialImageChooser from '../MaterialImageChooser';
import { supabase } from '../../lib/supabaseClient';
import { SERVICES_OFFERED, COST_TYPES } from '../../lib/constants';
import { lineFromBook, pastedCostLines, findBookItem } from '../../lib/estimateBuilder';
import { nameKey } from '../../lib/priceBook';
import { gridMove, isTyping } from '../../lib/gridKeys';

export const money = v => (Number(v) || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const TYPES = [{ value: 'material', label: 'Material' }, ...COST_TYPES];
const typeOf = it => (it.category === 'labor' ? it.cost_type || 'subcontractor' : 'material');
const text = v => (v === null || v === undefined ? '' : String(v));
const QTY = { material: 'Qty', labor: 'Hours', supervision: 'Hours', subcontractor: 'Qty' };
const COST = { material: 'Unit cost', labor: 'Rate', supervision: 'Rate', subcontractor: 'Flat cost' };

// Uploaded photos live in a private bucket and need a signed address.
function Photo({ item }) {
  const [signed, setSigned] = useState('');
  useEffect(() => {
    let cancelled = false;
    setSigned('');
    if (!item.image_url && item.image_storage_path) {
      supabase.storage.from('job-photos').createSignedUrl(item.image_storage_path, 3600)
        .then(({ data }) => { if (!cancelled) setSigned(data?.signedUrl || ''); });
    }
    return () => { cancelled = true; };
  }, [item.image_url, item.image_storage_path]);
  const src = item.image_url || signed;
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className="eb-photo" src={src} alt={`Photo for ${item.description || 'this material'}`} /> : null;
}

function Line({ item, price, locked, ledger, onChange, onDelete, onSaveToBook }) {
  const [open, setOpen] = useState(false);
  const [calc, setCalc] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [bookNote, setBookNote] = useState('');
  const [addingWaste, setAddingWaste] = useState(false);
  const [wasteText, setWasteText] = useState('');
  const [alsoBook, setAlsoBook] = useState(false);
  const save = useRef(onSaveToBook);
  save.current = onSaveToBook;
  const latest = useRef(item);
  latest.current = item;
  // While the box is ticked, a changed cost, unit or margin is copied to the
  // price book once typing stops. Renaming a line does not.
  useEffect(() => {
    if (!alsoBook || locked) return undefined;
    const timer = setTimeout(async () => setBookNote(await save.current(latest.current)), 1200);
    return () => clearTimeout(timer);
  }, [alsoBook, locked, item.unit_price, item.unit_label, item.margin_percent]);
  const type = typeOf(item);
  const material = type === 'material';
  const sub = type === 'subcontractor';

  function setType(next) {
    if (next === 'material') onChange({ category: 'material', unit_label: null });
    else onChange({ category: 'labor', cost_type: next, ...(material ? { unit_label: next === 'supervision' ? null : SERVICES_OFFERED[0], ...dropWaste(item) } : {}) });
  }
  const margin = value => {
    const n = value.trim() === '' ? null : Number(value);
    if (n === null || (Number.isFinite(n) && n >= 0 && n < 100)) onChange({ margin_percent: n });
  };

  const waste = material ? wasteOf(item) : null;
  const showWaste = material && !locked && (!!waste || addingWaste);

  return (
    <div className="eb-line" onKeyDown={e => { if (e.key === 'Escape' && open && !choosing) { e.stopPropagation(); setOpen(false); e.currentTarget.querySelector('.eb-more')?.focus(); } }}>
      <div className="eb-row">
        <label className="eb-desc"><span>Description</span>
          <input data-col="description" value={text(item.description)} disabled={locked} onChange={e => onChange({ description: e.target.value })} />
        </label>
        <label><span>{sub ? 'Qty' : QTY[type]}</span>
          <MathInput data-col="quantity" value={text(material ? measuredQty(item) : item.quantity)} disabled={locked} onChange={v => onChange(material ? quantityPatch(item, v) : { quantity: v, qty_source: null })} />
        </label>
        {ledger && (
          <label className="eb-unit"><span>Unit</span>
            {material
              ? <input data-col="unit" value={text(item.unit_label)} disabled={locked} placeholder="ea" onChange={e => onChange({ unit_label: e.target.value })} />
              : <output>{type === 'subcontractor' ? 'flat' : 'hours'}</output>}
          </label>
        )}
        <label><span>{ledger ? 'Your cost' : COST[type]}</span>
          <MathInput data-col="cost" value={text(item.unit_price)} disabled={locked} onChange={v => onChange({ unit_price: v })} />
        </label>
        <div className="eb-num"><span>{ledger ? 'Client sees' : 'Sells for'}</span><b>{money(price?.sell)}</b></div>
        <button type="button" className="btn btn-sm eb-more" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Close' : 'Details'}</button>
      </div>
      <div className="eb-sub">
        {TYPES.find(t => t.value === type)?.label}
        {item.unit_label ? ` · ${item.unit_label}` : ''}
        {` · margin ${Math.round((price?.margin || 0) * 10) / 10}%${item.margin_percent !== null && item.margin_percent !== undefined ? ' (set here)' : ''}`}
        {item.qty_source?.kind === 'shower' ? ' · quantity from shower size' : ''}
        {alsoBook ? ' · changes also update the price book' : ''}
        {waste ? <b>{` · buy ${text(item.quantity)}${item.unit_label ? ` ${item.unit_label}` : ''} (${text(waste.net) || 0} + ${waste.percent}% waste)`}</b> : null}
        {item.needs_price && <span className="error-text"> · needs your cost{!locked && <> <button type="button" className="scope-line-link" onClick={() => onChange({ needs_price: false })}>No charge</button></>}</span>}
        {material && !locked && !showWaste && <> · <button type="button" className="scope-line-link" onClick={() => setAddingWaste(true)}>Add waste %</button></>}
        {showWaste && (
          <span className="eb-waste">
            <label>Waste %<MathInput value={text(waste ? waste.percent : wasteText)} autoFocus={addingWaste && !waste} onChange={v => { setAddingWaste(true); setWasteText(v); onChange(wastePatch(item, { percent: v })); }} /></label>
            {waste && <label><input type="checkbox" checked={waste.roundUp !== false} onChange={e => onChange(wastePatch(item, { roundUp: e.target.checked }))} />Round up to whole</label>}
          </span>
        )}
      </div>
      {open && (
        <div className="eb-drawer">
          <div className="eb-grid3">
            <label>Type
              <select value={type} disabled={locked} onChange={e => setType(e.target.value)}>{TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
            </label>
            {material ? (
              <label>Unit<input value={text(item.unit_label)} disabled={locked} placeholder="ea, sq ft" onChange={e => onChange({ unit_label: e.target.value })} /></label>
            ) : (
              <label>Trade
                <select value={text(item.unit_label)} disabled={locked} onChange={e => onChange({ unit_label: e.target.value || null })}>
                  <option value="">{type === 'supervision' ? 'All trades' : 'Choose a trade'}</option>
                  {item.unit_label && !SERVICES_OFFERED.includes(item.unit_label) && <option value={item.unit_label}>{item.unit_label}</option>}
                  {SERVICES_OFFERED.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
            )}
            <label>Margin %
              <input key={text(item.margin_percent)} inputMode="decimal" defaultValue={text(item.margin_percent)} disabled={locked} placeholder="Estimate default" onBlur={e => margin(e.target.value)} />
            </label>
          </div>
          <div className="eb-sub">Cost {money(price?.cost)}{material && price && price.cost !== price.base ? ` including ${money(price.cost - price.base)} sales tax` : ''}</div>
          {material && <Photo item={item} />}
          {!locked && (
            <label className="eb-bookbox">
              <input type="checkbox" checked={alsoBook} onChange={e => { setAlsoBook(e.target.checked); setBookNote(''); }} />
              <span>Also update the price book</span>
            </label>
          )}
          {!locked && (
            <div className="eb-actions">
              {material && <button type="button" className="btn btn-sm" onClick={() => setChoosing(true)}>{item.image_url || item.image_storage_path ? 'Change photo' : 'Add photo'}</button>}
              {material && (item.image_url || item.image_storage_path) && <button type="button" className="btn btn-sm" onClick={() => onChange({ image_url: null, image_storage_path: null, image_source: null })}>Remove photo</button>}
              {material && <button type="button" className="btn btn-sm" onClick={() => setCalc(c => !c)}>Shower size</button>}
              <button type="button" className="btn btn-sm" onClick={async () => setBookNote(await onSaveToBook(item))}>Save to price book</button>
              <button type="button" className="btn btn-sm" onClick={onDelete}>Delete line</button>
              <span role="status" className="eb-sub">{bookNote}</span>
            </div>
          )}
          {choosing && !locked && (
            <MaterialImageChooser jobId={item.job_id} itemId={item.id} onClose={() => setChoosing(false)}
              onSelected={patch => { onChange(patch); setChoosing(false); }} />
          )}
          {calc && !locked && (
            <ShowerCalc
              initial={item.qty_source?.kind === 'shower' ? item.qty_source.input : null}
              onClose={() => setCalc(false)}
              onUse={(total, input) => { onChange({ quantity: total, unit_label: 'sq ft', qty_source: { kind: 'shower', input } }); setCalc(false); }}
            />
          )}
        </div>
      )}
    </div>
  );
}

// Typing a name offers matching price book items. Anything else adds a new line.
function AddLine({ book, onAdd, ledger }) {
  const [name, setName] = useState('');
  const [type, setType] = useState('material');
  const [trade, setTrade] = useState(SERVICES_OFFERED[0]);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');
  const matches = useMemo(() => {
    const words = nameKey(name).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return book.filter(b => words.every(w => nameKey(b.name).includes(w))).slice(0, 6);
  }, [name, book]);
  const preview = useMemo(() => pastedCostLines(pasted, book, trade), [pasted, book, trade]);

  async function add(lines) {
    if (await onAdd(lines)) { setName(''); setPasted(''); setPasting(false); }
  }
  function submit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    const match = findBookItem(book, name, type);
    if (match) return add([lineFromBook(match, 1, trade)]);
    const material = type === 'material';
    return add([{
      category: material ? 'material' : 'labor', ...(material ? {} : { cost_type: type }),
      description: name.trim(), quantity: 1, unit_price: 0,
      unit_label: material || type === 'supervision' ? null : trade, source: 'manual',
    }]);
  }

  return (
    <div className="eb-add">
      <form onSubmit={submit} className="eb-addrow">
        <input data-add-line aria-label="Add a cost line" placeholder={ledger ? '+ Add a line: type a name' : 'Add a cost line: type a name'} value={name} onChange={e => setName(e.target.value)} />
        <select aria-label="Type for a new line" value={type} onChange={e => setType(e.target.value)}>{TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
        {type !== 'material' && (
          <select aria-label="Trade for a new line" value={trade} onChange={e => setTrade(e.target.value)}>{SERVICES_OFFERED.map(t => <option key={t} value={t}>{t}</option>)}</select>
        )}
        <button type="submit" className="btn btn-primary btn-sm">Add</button>
        <button type="button" className="btn btn-sm" aria-expanded={pasting} onClick={() => setPasting(p => !p)}>{ledger ? 'Paste a list' : 'Paste rows'}</button>
      </form>
      {matches.length > 0 && (
        <div className="eb-matches">
          {matches.map(m => (
            <button key={m.id} type="button" onClick={() => add([lineFromBook(m, 1, trade)])}>
              <span>{m.name}</span><small>{TYPES.find(t => t.value === m.cost_type)?.label} · {money(m.unit_cost)}{m.unit ? ` per ${m.unit}` : ''}</small>
            </button>
          ))}
        </div>
      )}
      {pasting && (
        <div>
          <div className="eb-sub">Columns: Description, Qty, Unit, Cost, Type. A blank cost comes from the price book.</div>
          <textarea rows={5} aria-label="Paste cost rows" value={pasted} onChange={e => setPasted(e.target.value)} style={{ width: '100%' }} />
          {preview.errors.slice(0, 5).map(err => <div key={err} className="error-text">{err}</div>)}
          <button type="button" className="btn btn-primary btn-sm" disabled={!preview.lines.length} onClick={() => add(preview.lines)}>Add {preview.lines.length} lines</button>
        </div>
      )}
    </div>
  );
}

export default function CostLines({ items, prices, book, locked, ledger, onChange, onDelete, onAdd, onSaveToBook }) {
  const root = useRef(null);
  // L adds a line, / searches the price book. Both go to the add box.
  useEffect(() => {
    if (locked) return undefined;
    const onKey = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector('[role="dialog"]')) return;
      if (e.key !== 'l' && e.key !== 'L' && e.key !== '/') return;
      const box = root.current?.querySelector('[data-add-line]');
      if (box) { e.preventDefault(); box.focus(); box.scrollIntoView({ block: 'nearest' }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [locked]);

  return (
    <div ref={root} onKeyDown={e => gridMove(e, root.current)}>
      {items.length === 0 && <div className="empty-state" style={{ padding: '10px 0' }}>No costs yet.</div>}
      {ledger && items.length > 0 && (
        <div className="eb-row eb-colheads" aria-hidden="true"><span>Line</span><span>Qty</span><span>Unit</span><span>Your cost</span><span className="eb-num">Client sees</span><span /></div>
      )}
      {items.map(it => (
        <Line key={it.id} item={it} price={prices[it.id]} locked={locked} ledger={ledger}
          onChange={patch => onChange(it.id, patch)} onDelete={() => onDelete(it)} onSaveToBook={onSaveToBook} />
      ))}
      {!locked && <AddLine book={book} onAdd={onAdd} ledger={ledger} />}
      {!locked && <div className="eb-sub eb-keys">Keys: L or / to add a line, up and down arrows or Enter to move between lines, Esc to close details.</div>}
    </div>
  );
}
