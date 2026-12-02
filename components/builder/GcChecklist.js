'use client';
// General conditions as a checklist: work days in, lines out. Each Choice has
// its own. Nothing here is AI and no rate is guessed.
import { useEffect, useMemo, useRef, useState } from 'react';
import { checklist, totals, wording, needsCost, lineSell } from '../../lib/gcRules';
import * as db from '../../lib/estimateBuilderData';
import { askConfirm } from '../../lib/dialogs';
import { money } from './CostLines';

export default function GcChecklist({ data, jobId, general, choices, rules, companyMargin, busy, run }) {
  const { job } = data;
  const targets = choices.length ? choices.map(c => ({ id: c.id, label: c.label, row: c.row })) : [{ id: null, label: 'This estimate', row: job }];
  const [pick, setPick] = useState(targets[0].id);
  const target = targets.find(t => t.id === pick) || targets[0];
  const saved = (data.gc || []).find(r => (r.choice_id || null) === target.id) || null;
  const using = (data.gc || []).length > 0;

  if (!using) {
    return (
      <div className="card">
        <h3>General conditions checklist</h3>
        <div className="eb-sub">Enter the work days and the lines fill in from your rates{choices.length ? ', separately for each Choice' : ''}.</div>
        {!rules.locked && (
          <div className="eb-actions">
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={async () => {
              const typed = data.items.some(i => i.group_id === general.id && !i.merged_from_group_id) || Number(general.price) > 0;
              if (typed && !(await askConfirm('Start the checklist? It replaces the costs, wording and price typed on General conditions.'))) return;
              run(async () => {
                for (const t of targets) await db.saveGc(jobId, t.id, build(data, general, t, null, companyMargin));
              });
            }}>Use the checklist</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="card">
      <h3>General conditions</h3>
      {choices.length > 0 && (
        <div className="eb-chips" role="tablist" aria-label="General conditions by Choice">
          {targets.map(t => {
            const row = data.gc.find(r => r.choice_id === t.id);
            return (
              <button key={t.id} type="button" role="tab" aria-selected={t.id === target.id} className={`eb-chip ${t.id === target.id ? 'active' : ''}`} onClick={() => setPick(t.id)}>
                <span>{t.label}</span><small>{row?.price ? money(row.price) : row ? 'Not priced yet' : 'Not set'}</small>
              </button>
            );
          })}
        </div>
      )}
      <Editor key={`${target.id}|${saved?.updated_at || 'new'}`} data={data} jobId={jobId} general={general} target={target} targets={targets} saved={saved}
        rules={rules} companyMargin={companyMargin} busy={busy} run={run} />
      {!rules.locked && (
        <div className="eb-actions">
          <button type="button" className="scope-line-link" disabled={busy} onClick={async () => {
            if (!(await askConfirm('Stop using the checklist? General conditions go back to one charge that you type.'))) return;
            run(() => db.clearGc(jobId));
          }}>Stop using the checklist</button>
        </div>
      )}
    </div>
  );
}

const daysOf = (target, saved) => saved?.work_days ?? target.row.duration_days ?? '';
const marginOf = (target, companyMargin) => target.row.estimate_margin_percent ?? companyMargin;

// The row to save for one Choice, or for the whole estimate.
function build(data, general, target, edited, companyMargin) {
  const saved = (data.gc || []).find(r => (r.choice_id || null) === target.id) || null;
  const days = edited ? edited.days : daysOf(target, saved);
  const lines = edited ? edited.lines : checklist({ rules: data.gcRules, days, city: data.job.project_city, saved: saved?.lines });
  const margin = target.id === null ? general.row.estimate_margin_percent ?? marginOf(target, companyMargin) : marginOf(target, companyMargin);
  const sum = totals(lines, margin);
  return {
    work_days: days === '' ? null : Number(days), lines, cost: sum.cost, price: sum.price,
    ...wording(lines, { scope: target.id ? 'Choice' : 'project', idPrefix: `gc-${String(target.id || 'job').slice(0, 8)}` }),
  };
}

function Editor({ data, jobId, general, target, targets, saved, rules, companyMargin, busy, run }) {
  const [days, setDays] = useState(daysOf(target, saved));
  const [lines, setLines] = useState(() => checklist({ rules: data.gcRules, days: daysOf(target, saved), city: data.job.project_city, saved: saved?.lines }));
  const [dirty, setDirty] = useState(false);
  const margin = target.id === null ? general.row.estimate_margin_percent ?? marginOf(target, companyMargin) : marginOf(target, companyMargin);
  const sum = useMemo(() => totals(lines, margin), [lines, margin]);
  const said = wording(lines, { scope: target.id ? 'Choice' : 'project' });
  const locked = rules.locked;
  const latest = useRef({ days, lines });
  latest.current = { days, lines };

  const save = () => run(async () => {
    const row = build(data, general, target, latest.current, companyMargin);
    await db.saveGc(jobId, target.id, row);
    // A rate left blank in the rules learns what was just typed.
    const learned = new Map();
    for (const l of row.lines) {
      const rule = data.gcRules.find(r => r.key === l.key);
      if (rule && rule.rate === null && l.costTyped && Number(l.unit_cost) > 0) {
        await db.learnRate(l.key, Number(l.unit_cost));
        learned.set(l.key, Number(l.unit_cost));
      }
    }
    // The other Choices pick up a new rate straight away. A sent estimate waits.
    if (!learned.size || rules.manualPrice) return;
    const updated = { ...data, gcRules: data.gcRules.map(r => (learned.has(r.key) ? { ...r, rate: learned.get(r.key) } : r)) };
    for (const t of targets) {
      if (t.id === target.id || !data.gc.some(r => (r.choice_id || null) === t.id)) continue;
      await db.saveGc(jobId, t.id, build(updated, general, t, null, companyMargin));
    }
  });

  // A sent estimate changes only when asked. Before that, leaving a box saves.
  const auto = !rules.manualPrice;
  const [pending, setPending] = useState(0);
  useEffect(() => { if (pending && auto && !locked) save(); }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = (nextDays, nextLines) => { setDays(nextDays); setLines(nextLines); setDirty(true); };
  const changeDays = value => apply(value, checklist({ rules: data.gcRules, days: value, city: data.job.project_city, saved: lines }));
  const set = (key, patch) => apply(days, lines.map(l => (l.key === key ? { ...l, ...patch } : l)));
  const commit = () => { if (dirty) { setDirty(false); setPending(n => n + 1); } };

  return (
    <div onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) commit(); }}>
      <label className="eb-note eb-gc-days"><span>Work days{target.id ? ' for this Choice (also shown to the client as its length)' : ''}</span>
        <input inputMode="decimal" value={days} disabled={locked} onChange={e => changeDays(e.target.value.replace(/[^\d.]/g, ''))} style={{ maxWidth: 120 }} />
      </label>
      {lines.map(l => (
        <div key={l.key} className="eb-gc-row">
          <label className="eb-gc-on"><input type="checkbox" checked={!!l.on} disabled={locked} onChange={e => set(l.key, { on: e.target.checked })} /><span>{l.label}</span></label>
          <label><span>Qty{l.unit ? ` (${l.unit})` : ''}</span><input inputMode="decimal" value={l.qty ?? ''} disabled={locked || !l.on} onChange={e => set(l.key, { qty: e.target.value.replace(/[^\d.]/g, ''), qtyTyped: true })} /></label>
          <label><span>Your cost each</span><input inputMode="decimal" value={l.unit_cost ?? ''} disabled={locked || !l.on} onChange={e => set(l.key, { unit_cost: e.target.value.replace(/[^\d.]/g, ''), costTyped: true, noCharge: false })} /></label>
          <div className="eb-num"><span>Client sees</span><b>{l.on && !needsCost(l) ? money(lineSell(l, margin)) : ''}</b></div>
          {needsCost(l) && <div className="error-text eb-gc-note">Needs your cost{!locked && <> <button type="button" className="scope-line-link" onClick={() => set(l.key, { noCharge: true })}>No charge</button></>}</div>}
        </div>
      ))}
      {!locked && (
        <div className="eb-actions">
          <button type="button" className="btn btn-sm" onClick={() => apply(days, [...lines, { key: `custom-${Date.now()}`, label: 'Other', phrase: 'other site needs', unit: '', on: true, qty: 1, unit_cost: null, qtyTyped: true, costTyped: true }])}>+ Add a line</button>
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => { setDirty(false); save(); }}>{rules.manualPrice ? 'Update price' : 'Save'}</button>
        </div>
      )}
      {lines.filter(l => l.key.startsWith('custom-')).map(l => (
        <label key={`name-${l.key}`} className="eb-note">Name of the added line
          <input value={l.label} disabled={locked} onChange={e => set(l.key, { label: e.target.value, phrase: e.target.value.toLowerCase() })} />
        </label>
      ))}
      <div className="eb-grid3 eb-totals">
        <div className="eb-num"><span>Your cost</span><b>{money(sum.cost)}</b></div>
        <div className="eb-num"><span>Margin</span><b>{Number(margin)}%</b></div>
        <div className="eb-num"><span>Client sees</span><b>{sum.price === null ? (sum.needsDays ? 'Needs work days' : 'Needs costs') : money(sum.price)}</b></div>
      </div>
      {said.description && <div className="eb-sub">The client reads: {said.description}</div>}
    </div>
  );
}
