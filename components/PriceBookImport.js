'use client';
import { useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { textToRows, readRows, planImport } from '../lib/priceBook';

// Paste from a spreadsheet, or open a file. Nothing is saved until the preview
// has been shown and Import is pressed.
// With bare, the screen around it owns the open button and may hand in text
// that was pasted into the price book.
export default function PriceBookImport({ items, onDone, bare = false, initialText = '' }) {
  const [open, setOpen] = useState(bare);
  const [text, setText] = useState(initialText);
  const [fileRows, setFileRows] = useState(null);
  const [fileName, setFileName] = useState('');
  const [defaultType, setDefaultType] = useState('material');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const fileRef = useRef(null);

  const rows = useMemo(() => readRows(fileRows || textToRows(text), defaultType), [text, fileRows, defaultType]);
  const plan = useMemo(() => planImport(rows, items), [rows, items]);
  const changes = plan.add.length + plan.update.length;

  async function readFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNote('');
    try {
      if (/\.(csv|tsv|txt)$/i.test(file.name)) setFileRows(textToRows(await file.text()));
      else {
        const XLSX = await import('xlsx');
        const book = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const sheet = book.Sheets[book.SheetNames[0]];
        setFileRows(XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, defval: '' }));
      }
      setFileName(file.name);
    } catch (err) {
      setNote(`That file could not be read: ${err.message}`);
    }
  }

  async function run() {
    setBusy(true);
    setNote('');
    let added = 0;
    let updated = 0;
    try {
      for (let i = 0; i < plan.add.length; i += 200) {
        // Every row in one request needs the same columns.
        const batch = plan.add.slice(i, i + 200).map(r => ({ unit: null, margin_percent: null, trade: null, ...r }));
        const { error } = await supabase.from('price_book_items').insert(batch);
        if (error) throw error;
        added += batch.length;
      }
      for (const u of plan.update) {
        const { error } = await supabase.from('price_book_items').update(u.patch).eq('id', u.id);
        if (error) throw error;
        updated += 1;
      }
      setText(''); setFileRows(null); setFileName('');
      setNote(`Done: ${added} added, ${updated} updated.`);
    } catch (err) {
      setNote(`Stopped after ${added} added and ${updated} updated: ${err.message}`);
    } finally {
      setBusy(false);
      await onDone();
    }
  }

  return (
    <div className={bare ? 'pb-bare' : 'card'}>
      <div className="pb-filters">
        {!bare && <button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen(o => !o)}>Paste or import a list</button>}
        <span role="status" style={{ fontSize: 12.5, color: 'var(--ink-soft)' }}>{note}</span>
      </div>
      {open && (
        <>
          <div style={{ fontSize: 12, color: 'var(--ink-soft)', margin: '10px 0 6px' }}>
            Columns: Name, Unit, Cost, Type, Margin, Trade. Or include a heading row with Name and Cost in any order.
          </div>
          {fileRows ? (
            <div style={{ fontSize: 13, marginBottom: 8 }}>
              From {fileName}. <button type="button" className="btn btn-sm" onClick={() => { setFileRows(null); setFileName(''); }}>Clear file</button>
            </div>
          ) : (
            <textarea rows={6} value={text} onChange={e => { setText(e.target.value); setNote(''); }} aria-label="Paste rows here" placeholder="Paste rows here" style={{ width: '100%' }} />
          )}
          <div className="pb-filters" style={{ marginTop: 8 }}>
            <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()}>Open a file</button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" onChange={readFile} style={{ display: 'none' }} />
            <label className="pb-check">Type when blank
              <select value={defaultType} onChange={e => setDefaultType(e.target.value)}>
                <option value="material">Material</option><option value="labor">Labor</option><option value="supervision">Supervision</option><option value="subcontractor">Subcontractor</option>
              </select>
            </label>
          </div>
          {rows.length > 0 && (
            <div style={{ marginTop: 10, fontSize: 13 }}>
              <b>{plan.add.length}</b> new, <b>{plan.update.length}</b> changed, {plan.same} unchanged, {plan.errors.length} skipped.
              <ul className="pb-history">
                {plan.errors.slice(0, 8).map(e => <li key={`e${e.line}`}>Row {e.line} skipped: {e.error}</li>)}
                {plan.update.slice(0, 8).map(u => <li key={u.id}>{u.name}: {'unit_cost' in u.patch ? `cost ${Number(u.from.unit_cost).toFixed(2)} to ${u.patch.unit_cost.toFixed(2)}` : 'details change'}</li>)}
                {plan.add.slice(0, 8).map(a => <li key={`${a.cost_type}${a.name}`}>New: {a.name} at {a.unit_cost.toFixed(2)}</li>)}
              </ul>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy || changes === 0} onClick={run}>{busy ? 'Importing…' : `Import ${changes}`}</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
