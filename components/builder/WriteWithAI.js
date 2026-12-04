'use client';
// A sentence or a blurb in, scopes and General Conditions suggestions out.
// Everything is reviewed here before any of it goes on the estimate.
import { useState } from 'react';
import { authedFetch } from '../../lib/aiFetch';
import { newSuggestions } from '../../lib/aiScope';

export default function WriteWithAI({ jobId, projectType, targets, activeKey, gcLines, canGc, canOption, canScope, scopesMode, busy, onApply, note, setNote }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(null);
  const parts = targets.filter(t => t.kind !== 'general');
  const current = parts.find(t => t.key === activeKey) || parts[0];

  async function write() {
    setLoading(true);
    setError('');
    try {
      const res = await authedFetch('/api/ai/estimate-scope', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, projectType, note, existing: parts.flatMap(t => (t.row.scope_items || []).map(l => l.text)).filter(Boolean) }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Could not write the scope.');
      const many = body.scopes.length > 1;
      setDraft({
        scopes: body.scopes.map(s => ({ ...s, to: many && canScope ? 'scope' : many && canOption ? 'option' : current?.key || 'scope' })),
        gc: canGc ? newSuggestions(body.generalConditions, gcLines).map(s => ({ ...s, on: true })) : [],
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const setScope = (i, patch) => setDraft(d => ({ ...d, scopes: d.scopes.map((s, n) => (n === i ? { ...s, ...patch } : s)) }));
  const setGc = (i, on) => setDraft(d => ({ ...d, gc: d.gc.map((g, n) => (n === i ? { ...g, on } : g)) }));

  async function add() {
    const done = await onApply({ scopes: draft.scopes.filter(s => s.to !== 'skip'), gc: draft.gc.filter(g => g.on) });
    if (done) { setDraft(null); setNote(''); }
  }

  return (
    <div className="card">
      <h3>Write with AI</h3>
      <label className="eb-note">A sentence about the work, or a blurb covering every scope
        <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Tile shower in the primary, new floors in both bathrooms, and replace the kitchen counters" />
      </label>
      {error && <div className="error-text">{error}</div>}
      {!draft && (
        <div className="eb-actions">
          <button type="button" className="btn btn-sm btn-primary" disabled={loading || !note.trim()} onClick={write}>{loading ? 'Writing…' : 'Write scope'}</button>
        </div>
      )}
      {draft && (
        <>
          {draft.scopes.map((s, i) => (
            <div key={i} className="eb-ai-scope">
              <input aria-label="Scope title" value={s.title} onChange={e => setScope(i, { title: e.target.value })} />
              <ul className="eb-list">{s.lines.map((l, n) => <li key={n}><b>{l.text}</b>{l.detail ? ` ${l.detail}` : ''}</li>)}</ul>
              <label className="eb-note">Put it on
                <select value={s.to} onChange={e => setScope(i, { to: e.target.value })}>
                  {parts.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
                  {canScope && <option value="scope">A new scope (client picks any or all)</option>}
                  {canOption && <option value="option">{scopesMode ? 'A new add-on for the whole project' : 'A new Option (client picks any)'}</option>}
                  {!scopesMode && <option value="choice">A new Choice (client picks one)</option>}
                  <option value="skip">Leave it out</option>
                </select>
              </label>
            </div>
          ))}
          {draft.gc.length > 0 && (
            <>
              <h4>Add to General Conditions</h4>
              {draft.gc.map((g, i) => (
                <label key={g.key || g.label} className="eb-ai-gc"><input type="checkbox" checked={g.on} onChange={e => setGc(i, e.target.checked)} />
                  <span><b>{gcLines.find(l => l.key === g.key)?.label || g.label}</b>{g.why ? ` ${g.why}` : ''}</span>
                </label>
              ))}
            </>
          )}
          <div className="eb-actions">
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={add}>Add to estimate</button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setDraft(null)}>Discard</button>
          </div>
        </>
      )}
    </div>
  );
}
