'use client';
import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import AIScopeGenerator from './AIScopeGenerator';
import VoiceScopeRecorder from './VoiceScopeRecorder';
import AssemblyPicker from './AssemblyPicker';
import ScopeLines from './ScopeLines';
import { withLineIds, linesForSave, appendLines } from '../lib/scopeItems';

// The scope builder for one Option. It behaves like the job's own scope
// editor: From assembly and Generate scope with AI add lines, the lines are
// edited here, and nothing is stored until Save scope is pressed.
//
// The one difference is where the trade breakdown goes. Generate scope with
// AI also returns an action list, and for an Option that list is saved to
// the Option's own list (estimate_group_actions), not the job's, so work
// orders and the schedule never see work the customer has not chosen.
//
// Keeps its own copy of the lines, seeded once from `initialItems`, so a
// refresh of the parent never overwrites what is being typed.
export default function ScopeBuilder({ jobId, groupId, projectType, initialItems, disabled, onSave, onActionsAdded }) {
  const [items, setItems] = useState(() => withLineIds(initialItems));
  const [aiOpen, setAiOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function append(newItems) {
    setItems(prev => appendLines(prev, newItems));
    setDirty(true);
  }
  function change(next) { setItems(next); setDirty(true); }

  async function save() {
    setSaving(true);
    setError('');
    try {
      await onSave(linesForSave(items));
      setDirty(false);
    } catch (err) {
      setError(err.message || 'Could not save the scope.');
    } finally {
      setSaving(false);
    }
  }

  async function saveTradeActions(tradeActions) {
    const { error: insertError } = await supabase
      .from('estimate_group_actions')
      .insert(tradeActions.map(a => ({ ...a, job_id: jobId, group_id: groupId })));
    if (insertError) {
      setError(insertError.message.includes('estimate_group_actions')
        ? 'Option trade breakdowns need migration 178 run in Supabase first.'
        : 'Failed to save the generated trade actions: ' + insertError.message);
      return;
    }
    onActionsAdded?.();
  }

  return (
    <div>
      <div className="scope-card-head" style={{ marginBottom: 8 }}>
        <label style={{ fontSize: 11, margin: 0 }}>Scope of work for this Option</label>
        {!disabled && (
          <div className="scope-card-actions-row">
            <AssemblyPicker align="right" onApply={append} />
            <button type="button" className="btn btn-sm" onClick={() => setAiOpen(o => !o)}>Generate scope with AI</button>
          </div>
        )}
      </div>

      {!disabled && (
        <>
          <AIScopeGenerator
            projectType={projectType}
            jobId={jobId}
            open={aiOpen}
            onOpenChange={setAiOpen}
            hideTrigger
            onGenerate={append}
            onTradeActions={saveTradeActions}
          />
          <VoiceScopeRecorder
            projectType={projectType}
            jobId={jobId}
            existingItems={items.filter(l => l.text.trim()).map(l => l.text)}
            onGenerate={append}
          />
        </>
      )}

      <ScopeLines lines={items} onChange={change} disabled={disabled} jobId={jobId} sourceKind="group" sourceId={groupId} />

      {error && <div style={{ fontSize: 12, color: '#a13f3f', marginTop: 6 }}>{error}</div>}
      <div className="section-actions">
        <button className="btn btn-primary btn-sm" onClick={save} disabled={disabled || saving || !dirty}>
          {saving ? 'Saving…' : 'Save scope'}
        </button>
        {dirty && !saving && <span style={{ fontSize: 11.5, color: 'var(--ink-soft)' }}>Unsaved changes</span>}
      </div>
    </div>
  );
}
