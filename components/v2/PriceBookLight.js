'use client';
// The price book as one ledger: defaults written as a sentence, a row that is
// always there for adding, and every value edited where it is read.
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { SERVICES_OFFERED, costTypeLabel } from '../../lib/constants';
import { usePriceItem } from '../../lib/usePriceItem';
import { itemPrice, parseAmount } from '../../lib/priceBook';
import { allRows } from '../../lib/estimateBuilderData';
import PriceBookImport from '../PriceBookImport';
import BookWording, { hasWording } from '../BookWording';
import { PriceHistory, priceMoney as money } from '../PriceBookRow';
import SectionHead from './SectionHead';

const typeLabel = t => (t === 'material' ? 'Material' : costTypeLabel(t));
const unitHint = t => (t === 'material' ? 'ea' : t === 'subcontractor' ? 'job' : 'hour');

function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 899px)');
    const apply = () => setNarrow(query.matches);
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, []);
  return narrow;
}

// How many estimates (jobs) each item has been used on.
function useUsage(ready) {
  const [usage, setUsage] = useState(null);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    allRows(() => supabase.from('job_estimate_items').select('id, job_id, price_book_item_id').not('price_book_item_id', 'is', null).order('id'))
      .then(rows => {
        if (!live) return;
        const jobs = new Map();
        for (const r of rows) {
          if (!jobs.has(r.price_book_item_id)) jobs.set(r.price_book_item_id, new Set());
          jobs.get(r.price_book_item_id).add(r.job_id);
        }
        setUsage(new Map([...jobs].map(([id, set]) => [id, set.size])));
      })
      .catch(() => {});
    return () => { live = false; };
  }, [ready]);
  return usage;
}
const usedText = (usage, id) => (!usage ? '' : usage.get(id) ? `Used on ${usage.get(id)} ${usage.get(id) === 1 ? 'estimate' : 'estimates'}` : 'Not used yet');

function Token({ label, value, onSave }) {
  const [draft, setDraft] = useState(null);
  const cancelled = useRef(false);
  if (draft === null) {
    return <button type="button" className="lt-token" aria-label={`${label}, ${value || 0} percent. Change`} onClick={() => { cancelled.current = false; setDraft(value); }}>{value || 0}%</button>;
  }
  return (
    <input className="lt-token" autoFocus inputMode="decimal" aria-label={`${label}, percent`} value={draft} onChange={e => setDraft(e.target.value)} onFocus={e => e.target.select()}
      onBlur={async () => {
        if (cancelled.current || draft === value) { setDraft(null); return; }
        if (await onSave(draft)) setDraft(null);
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur(); }
      }} />
  );
}

function TradeSelect({ value, onChange, label, blank = 'None' }) {
  return (
    <select className="lt-cell" aria-label={label} value={value || ''} onChange={e => onChange(e.target.value)}>
      <option value="">{blank}</option>
      {value && !SERVICES_OFFERED.includes(value) && <option value={value}>{value}</option>}
      {SERVICES_OFFERED.map(t => <option key={t} value={t}>{t}</option>)}
    </select>
  );
}

// Dollar sign at rest, plain number while typing.
function Money({ bind, ...rest }) {
  const [focused, setFocused] = useState(false);
  return (
    <input {...rest} {...bind} className={`lt-cell mono ${rest.className || ''}`} inputMode="decimal"
      value={focused ? bind.value : `$${bind.value}`}
      onFocus={e => { setFocused(true); bind.onFocus(); const el = e.target; requestAnimationFrame(() => el.select()); }}
      onBlur={e => { setFocused(false); bind.onBlur(e); }}
      onChange={bind.onChange} />
  );
}

function RowActions({ row, item, wording, onWording }) {
  return (
    <>
      {hasWording(item) && <button type="button" className="lt-text quiet" aria-expanded={wording} onClick={onWording}>Wording{item.scope_text ? ' ✓' : ''}</button>}
      <button type="button" className="lt-text quiet" aria-expanded={!!row.history} onClick={row.toggleHistory}>History</button>
      <button type="button" className="lt-text quiet" onClick={() => row.setActive(!item.active)}>{item.active ? 'Remove' : 'Restore'}</button>
    </>
  );
}

function DeskRow({ item, defaults, onSave, usage }) {
  const row = usePriceItem(item, defaults, onSave);
  const [wording, setWording] = useState(false);
  const name = item.name;
  return (
    <>
      <tr className="pbl-row">
        <td className="pbl-name">
          <input className="lt-cell strong" aria-label={`Name, ${name}`} {...row.bind('name')} />
          <small>{usedText(usage, item.id)}</small>
          <span className="pbl-actions"><RowActions row={row} item={item} wording={wording} onWording={() => setWording(w => !w)} /></span>
          {row.problem && <div role="alert" className="error-text">{row.problem}</div>}
        </td>
        <td>{typeLabel(item.cost_type)}</td>
        <td><input className="lt-cell" aria-label={`Unit, ${name}`} placeholder={unitHint(item.cost_type)} {...row.bind('unit')} /></td>
        <td className="r"><Money bind={row.bind('unit_cost')} aria-label={`Unit cost, ${name}`} /></td>
        <td className="r">
          <span className="pbl-percent">
            <input className="lt-cell mono" inputMode="decimal" aria-label={`Margin percent, ${name}`} placeholder={`${defaults.marginPercent}`} {...row.bind('margin_percent')} />%
          </span>
        </td>
        <td className="r" title={row.price?.taxCents ? `Includes ${money(row.price.taxCents)} sales tax in cost` : undefined}><b>{row.price ? money(row.price.sellCents) : ''}</b></td>
        <td><TradeSelect label={`Trade, ${name}`} value={item.trade} onChange={v => row.save({ trade: v || null })} /></td>
      </tr>
      {wording && <tr><td colSpan={7}><BookWording item={item} onSave={patch => onSave(item.id, patch)} /></td></tr>}
      {row.history && <tr><td colSpan={7}><PriceHistory history={row.history} /></td></tr>}
    </>
  );
}

function PhoneRow({ item, defaults, onSave, usage, open, onToggle }) {
  const row = usePriceItem(item, defaults, onSave);
  const margin = item.margin_percent === null ? defaults.marginPercent : Number(item.margin_percent);
  const [wording, setWording] = useState(false);
  return (
    <li className={`pbl-item ${open ? 'open' : ''}`}>
      <button type="button" className="pbl-summary" aria-expanded={open} onClick={onToggle}>
        <b>{item.name}</b><span className="lt-num">{row.price ? money(row.price.sellCents) : ''}</span>
        {!open && <small>{[typeLabel(item.cost_type), item.unit, `$${Number(item.unit_cost).toFixed(2)}`, `${margin}%`].filter(Boolean).join(' · ')}</small>}
      </button>
      {open && (
        <div className="pbl-fields">
          <label><span className="lt-eyebrow">Unit cost</span><Money bind={row.bind('unit_cost')} /></label>
          <label><span className="lt-eyebrow">Margin %</span><input className="lt-cell mono" inputMode="decimal" placeholder={`${defaults.marginPercent}`} {...row.bind('margin_percent')} /></label>
          <label><span className="lt-eyebrow">Name</span><input className="lt-cell" {...row.bind('name')} /></label>
          <label><span className="lt-eyebrow">Unit</span><input className="lt-cell" placeholder={unitHint(item.cost_type)} {...row.bind('unit')} /></label>
          <label><span className="lt-eyebrow">Trade</span><TradeSelect label="Trade" value={item.trade} onChange={v => row.save({ trade: v || null })} /></label>
          <div className="pbl-foot"><span className="lt-sub">{[typeLabel(item.cost_type), usedText(usage, item.id)].filter(Boolean).join(' · ')}</span><RowActions row={row} item={item} wording={wording} onWording={() => setWording(w => !w)} /></div>
          {wording && <BookWording item={item} onSave={patch => onSave(item.id, patch)} />}
          <PriceHistory history={row.history} />
        </div>
      )}
      {row.problem && <div role="alert" className="error-text">{row.problem}</div>}
    </li>
  );
}

export default function PriceBookLight(p) {
  const { items, shown, types, defaults, defaultsForm, form, set, limit } = p;
  const narrow = useNarrow();
  const usage = useUsage(!!items);
  const [trade, setTrade] = useState('');
  const [importing, setImporting] = useState(null); // null closed, else pasted text
  const [openId, setOpenId] = useState(null);
  const addName = useRef(null);
  const list = useMemo(() => (trade ? shown.filter(i => i.trade === trade) : shown), [shown, trade]);
  const own = (items || []).filter(i => i.active && i.margin_percent !== null).length;
  const preview = parseAmount(form.unit_cost) > 0
    ? itemPrice({ cost_type: form.cost_type, unit_cost: parseAmount(form.unit_cost), margin_percent: parseAmount(form.margin_percent) }, defaults)
    : null;

  const saveDefault = key => async value => {
    const next = { ...defaultsForm, [key]: value };
    p.setDefaultsForm(next);
    p.setDefaultsNote('');
    const ok = await p.writeDefaults(next);
    if (!ok) p.setDefaultsForm(defaultsForm);
    return true;
  };

  async function add() {
    if (!form.name.trim()) return;
    if (await p.addItem({ preventDefault() {} })) addName.current?.focus();
  }
  const addKeys = e => {
    if (e.key === 'Enter') { e.preventDefault(); add(); }
    if (e.key === 'Escape') { set('name', ''); set('unit_cost', ''); set('unit', ''); set('margin_percent', ''); }
  };
  // A pasted block of rows opens the import preview. Nothing is saved yet.
  const paste = e => {
    const text = e.clipboardData.getData('text');
    if (/[\t\n]/.test(text.trim())) { e.preventDefault(); setImporting(text); }
  };

  const nameBox = (
    <input ref={addName} className="lt-cell strong" aria-label="New item name" placeholder="+ Type a new item name" value={form.name}
      onChange={e => set('name', e.target.value)} onKeyDown={addKeys} onPaste={paste} disabled={!items} />
  );
  const addFields = {
    type: <select className="lt-cell" aria-label="New item type" value={form.cost_type} onChange={e => set('cost_type', e.target.value)}>{types.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select>,
    unit: <input className="lt-cell" aria-label="New item unit" placeholder={unitHint(form.cost_type)} value={form.unit} onChange={e => set('unit', e.target.value)} onKeyDown={addKeys} />,
    cost: <input className="lt-cell mono" inputMode="decimal" aria-label="New item cost" placeholder="$0.00" value={form.unit_cost} onChange={e => set('unit_cost', e.target.value)} onKeyDown={addKeys} />,
    margin: <input className="lt-cell mono" inputMode="decimal" aria-label="New item margin percent" placeholder={`${defaults.marginPercent}%`} value={form.margin_percent} onChange={e => set('margin_percent', e.target.value)} onKeyDown={addKeys} />,
    trade: <TradeSelect label="New item trade" blank="Trade" value={form.trade} onChange={v => set('trade', v)} />,
  };
  const addButton = <button type="button" className="v2-btn v2-primary" onClick={add} disabled={p.adding || !items}>Add</button>;

  return (
    <div className="container lt">
      <h1 className="lt-title">Price book</h1>
      <div className="lt-head" style={{ marginTop: 8 }}>
        <div className="lt-sub">Your costs, in one place. Changes save when you leave a field. Estimates already written are not repriced.</div>
        <div role="status" className="lt-saved">{p.savedAt ? `✓ Saved ${p.savedAt}` : ''}</div>
      </div>
      {p.error && <div className="lt-error" role="alert">{p.error}</div>}

      <div className="lt-sentence">
        <p>
          New items get a <Token label="Default margin" value={defaultsForm.margin} onSave={saveDefault('margin')} /> margin, and estimates add{' '}
          <Token label="Sales tax on materials" value={defaultsForm.tax} onSave={saveDefault('tax')} /> sales tax on materials unless I change it on the job.
        </p>
        {own > 0 && <button type="button" className="lt-text" onClick={p.useDefaultEverywhere}>Apply {defaults.marginPercent}% to all items…</button>}
      </div>
      {p.defaultsNote && p.defaultsNote !== 'Saved.' && <div className="lt-error" role="alert">{p.defaultsNote}</div>}

      <section aria-labelledby="pb-all">
        <SectionHead id="pb-all" title={p.showRemoved ? 'Removed items' : 'All items'} count={items ? list.length : null}>
          <div className="pbl-filters">
            <input className="lt-cell" aria-label="Search the price book" placeholder="Type to filter" value={p.search} onChange={e => { p.setSearch(e.target.value); p.setLimit(200); }} />
            <TradeSelect label="Filter by trade" blank="All trades" value={trade} onChange={setTrade} />
            <select className="lt-cell" aria-label="Filter by type" value={p.type} onChange={e => p.setType(e.target.value)}><option value="">All types</option>{types.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
            <label className="pbl-check"><input type="checkbox" checked={p.showRemoved} onChange={e => p.setShowRemoved(e.target.checked)} /> Show removed</label>
            <button type="button" className="v2-btn" aria-expanded={importing !== null} onClick={() => setImporting(v => (v === null ? '' : null))}>Paste or import a list</button>
          </div>
        </SectionHead>
        {importing !== null && items && <PriceBookImport key={importing} items={items} onDone={p.reload} bare initialText={importing} />}

        {narrow ? (
          <>
            <div className="pbl-add">
              <div className="pbl-add-name">{nameBox}</div>
              {form.name && (
                <div className="pbl-fields">
                  <label><span className="lt-eyebrow">Unit cost</span>{addFields.cost}</label>
                  <label><span className="lt-eyebrow">Margin %</span>{addFields.margin}</label>
                  <label><span className="lt-eyebrow">Type</span>{addFields.type}</label>
                  <label><span className="lt-eyebrow">Unit</span>{addFields.unit}</label>
                  <label><span className="lt-eyebrow">Trade</span>{addFields.trade}</label>
                  <div className="pbl-foot"><span className="lt-sub">{preview ? `Sells for ${money(preview.sellCents)}` : ''}</span>{addButton}</div>
                </div>
              )}
            </div>
            <ul className="pbl-list">
              {list.slice(0, limit).map(i => <PhoneRow key={i.id} item={i} defaults={defaults} onSave={p.saveItem} usage={usage} open={openId === i.id} onToggle={() => setOpenId(id => (id === i.id ? null : i.id))} />)}
            </ul>
          </>
        ) : (
          <div className="lt-scroll">
            <table className="lt-ledger pbl-table">
              <thead><tr><th scope="col">Item</th><th scope="col">Type</th><th scope="col">Unit</th><th scope="col" className="r">Unit cost</th><th scope="col" className="r">Margin</th><th scope="col" className="r">Sells for</th><th scope="col">Trade</th></tr></thead>
              <tbody>
                <tr className="add">
                  <td className="pbl-name">{nameBox}{form.name && <span className="pbl-addbtn">{addButton}</span>}</td>
                  <td>{addFields.type}</td><td>{addFields.unit}</td><td className="r">{addFields.cost}</td><td className="r">{addFields.margin}</td>
                  <td className="r lt-muted">{preview ? money(preview.sellCents) : ''}</td><td>{addFields.trade}</td>
                </tr>
                {list.slice(0, limit).map(i => <DeskRow key={i.id} item={i} defaults={defaults} onSave={p.saveItem} usage={usage} />)}
              </tbody>
            </table>
          </div>
        )}
        {!items && <div className="lt-empty">Loading…</div>}
        {items && !list.length && <div className="lt-empty">{items.length ? 'Nothing matches.' : 'The price book is empty. Type a name above or paste a list.'}</div>}
        {items && list.length > 0 && (
          <div className="pbl-after">
            <span>Showing {Math.min(limit, list.length)} of {list.length}</span>
            {list.length > limit && <button type="button" className="lt-text" onClick={() => p.setLimit(l => l + 200)}>Show more</button>}
            {!narrow && <span className="lt-eyebrow">Enter saves or adds · Tab moves right · Esc undoes</span>}
          </div>
        )}
      </section>
    </div>
  );
}
