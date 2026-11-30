'use client';
import { useEffect, useState, useCallback, forwardRef, useImperativeHandle } from 'react';
import Link from 'next/link';
import { supabase } from '../lib/supabaseClient';
import { jobHref } from '../lib/links';
import ScopeLines from './ScopeLines';
import { withLineIds, linesForSave } from '../lib/scopeItems';
import { choiceTitle } from '../lib/estimateModel';
import { askConfirm, askText } from '../lib/dialogs';

function fmtMoney(v) {
  if (v === null || v === undefined || v === '') return 'Not priced yet';
  return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

// Choices: two or more separate scopes of work for the same project (e.g.
// "Choice A: patch repair" or "Choice B: full replacement"), each with its own
// scope. The customer picks exactly one on the estimate. Rendered by ScopeCard
// in place of the single scope editor when job.estimate_mode === 'multi'.
//
// Price is not typed here: each Choice is priced from its own cost build-up on
// the Cost tab. The Scope card's "Add Choice" button adds one through the ref.
const ScopeOptionsCard = forwardRef(function ScopeOptionsCard({ job, jobId }, ref) {
  const [options, setOptions] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('estimate_scope_options').select('*').eq('job_id', jobId).order('sort_order');
    setOptions(data || []);
    setLoaded(true);
  }, [jobId]);

  useEffect(() => {
    load();
    const channel = supabase.channel(`estimate-scope-options-${jobId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estimate_scope_options', filter: `job_id=eq.${jobId}` }, load)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [jobId, load]);

  const isLocked = !!job.estimate_groups_submitted_at;

  // `name` is passed when the caller already asked for one (the Scope card
  // does); otherwise this asks.
  async function addOption(name) {
    if (isLocked) return;
    const label = name || (await askText('Name this Choice (e.g. "Choice A: Patch repair"):'));
    if (!label || !label.trim()) return;
    setBusy(true);
    setError('');
    const { error: insertError } = await supabase.from('estimate_scope_options').insert({
      job_id: jobId,
      label: label.trim(),
      sort_order: options.length,
    });
    setBusy(false);
    if (insertError) { setError(insertError.message); return; }
    await load();
  }

  useImperativeHandle(ref, () => ({ addOption }));

  async function updateOption(id, patch) {
    setBusy(true);
    setError('');
    const { error: updateError } = await supabase.from('estimate_scope_options').update(patch).eq('id', id);
    setBusy(false);
    if (updateError) { setError(updateError.message); return; }
    await load();
  }

  async function deleteOption(o) {
    if (!(await askConfirm(`Delete "${o.label}"? This can't be undone.`))) return;
    setBusy(true);
    setError('');
    const { error: deleteError } = await supabase.from('estimate_scope_options').delete().eq('id', o.id);
    setBusy(false);
    if (deleteError) { setError(deleteError.message); return; }
    await load();
  }

  async function moveOption(o, dir) {
    const ordered = [...options].sort((a, b) => a.sort_order - b.sort_order);
    const idx = ordered.findIndex(x => x.id === o.id);
    const swapWith = ordered[idx + dir];
    if (!swapWith) return;
    setBusy(true);
    await Promise.all([
      supabase.from('estimate_scope_options').update({ sort_order: swapWith.sort_order }).eq('id', o.id),
      supabase.from('estimate_scope_options').update({ sort_order: o.sort_order }).eq('id', swapWith.id),
    ]);
    setBusy(false);
    await load();
  }

  if (!loaded) return null;

  return (
    <div>
      {error && <div style={{ fontSize: 12, color: '#a13f3f', marginBottom: 10 }}>{error}</div>}

      {options.length === 0 && <div className="empty-state">No Choices yet. Use Add Choice above to add at least two.</div>}
      {options.length === 1 && (
        <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginBottom: 10 }}>
          Add one more Choice. The customer needs two or more to pick between.
        </div>
      )}

      {options.map((o, idx) => (
        <ScopeOptionEditor
          key={o.id}
          option={o}
          jobId={jobId}
          isLocked={isLocked}
          isPicked={isLocked && job.selected_scope_option_id === o.id}
          isFirst={idx === 0}
          isLast={idx === options.length - 1}
          busy={busy}
          onUpdate={updateOption}
          onDelete={() => deleteOption(o)}
          onMove={dir => moveOption(o, dir)}
        />
      ))}

    </div>
  );
});

export default ScopeOptionsCard;

// Its own local item list (seeded once from the option, not resynced on
// every prop refresh) — same pattern as ScopeCard's single-scope editor —
// so typing a line isn't overwritten by a stale controlled value on the
// next keystroke or realtime refresh.
function ScopeOptionEditor({ option, jobId, isLocked, isPicked, isFirst, isLast, busy, onUpdate, onDelete, onMove }) {
  const [label, setLabel] = useState(() => choiceTitle(option.label, { signed: isLocked }));
  const [description, setDescription] = useState(option.description || '');
  const [days, setDays] = useState(option.duration_days ?? '');
  const [items, setItems] = useState(() => withLineIds(option.scope_items));
  const [dirty, setDirty] = useState(false);

  function change(next) { setItems(next); setDirty(true); }
  function saveScope() {
    onUpdate(option.id, { scope_items: linesForSave(items) });
    setDirty(false);
  }

  return (
    <div style={{ border: '1px solid var(--panel-line)', borderRadius: 6, padding: 14, marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <input
            value={label}
            onChange={e => setLabel(e.target.value)}
            onBlur={e => { if (e.target.value.trim() && e.target.value !== choiceTitle(option.label, { signed: isLocked })) onUpdate(option.id, { label: e.target.value.trim() }); }}
            style={{ fontWeight: 700, marginBottom: 6 }}
            disabled={isLocked}
          />
          <textarea
            value={description}
            placeholder="Description shown to the customer (optional)"
            onChange={e => setDescription(e.target.value)}
            onBlur={e => { if (e.target.value !== (option.description || '')) onUpdate(option.id, { description: e.target.value }); }}
            disabled={isLocked}
            rows={2}
          />
        </div>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          {isPicked && <span className="badge" style={{ background: '#3a6b45' }}>Picked</span>}
          <button className="btn btn-sm" onClick={() => onMove(-1)} disabled={busy || isFirst}>↑</button>
          <button className="btn btn-sm" onClick={() => onMove(1)} disabled={busy || isLast}>↓</button>
          <button className="btn btn-sm btn-danger" onClick={onDelete} disabled={busy || isLocked}>Delete</button>
        </div>
      </div>

      <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6, padding: '8px 12px' }}>
        <div style={{ fontSize: 13 }}>
          <span style={{ color: 'var(--ink-soft)' }}>Price: </span>
          <b>{fmtMoney(option.price)}</b>
        </div>
        <Link href={jobHref(jobId, 'cost', { costOption: option.id })} className="btn btn-sm">
          {option.price ? 'Update cost & price' : 'Price on Cost tab'} →
        </Link>
      </div>

      <div style={{ marginTop: 10 }}>
        <label style={{ fontSize: 11 }}>Scope of work for this Choice</label>
        <ScopeLines lines={items} onChange={change} disabled={isLocked} jobId={jobId} sourceKind="option" sourceId={option.id} />
        <div className="section-actions">
          <button className="btn btn-primary btn-sm" onClick={saveScope} disabled={isLocked || !dirty}>Save scope</button>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 400, margin: 0 }}>
            Working days
            <input inputMode="numeric" value={days} disabled={isLocked} style={{ width: 70 }}
              onChange={e => setDays(e.target.value)}
              onBlur={() => { const n = days === '' ? null : Number(days); if ((n === null || Number.isFinite(n)) && n !== (option.duration_days ?? null)) onUpdate(option.id, { duration_days: n }); }} />
          </label>
        </div>
      </div>
    </div>
  );
}
