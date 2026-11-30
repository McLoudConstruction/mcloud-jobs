'use client';
import { useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import AIScopeGenerator from './AIScopeGenerator';
import VoiceScopeRecorder from './VoiceScopeRecorder';
import AssemblyPicker from './AssemblyPicker';
import EstimateGuardrailBanner from './EstimateGuardrailBanner';
import ScopeOptionsCard from './ScopeOptionsCard';
import EstimateGroupsCard from './EstimateGroupsCard';
import { flagScheduleStale } from '../lib/scheduleStale';
import ScopeLines from './ScopeLines';
import { withLineIds, linesForSave, appendLines } from '../lib/scopeItems';
import { askConfirm, askText, notify } from '../lib/dialogs';

// The Scope card. Everything that adds to the estimate's scope lives in its
// header, top right:
//   row 1  From assembly, Generate scope with AI   (build the scope text)
//   row 2  Add Choice, Add Option      (change what the customer chooses between)
//
// A Choice is an entirely separate scope and price (Choice A: patch repair,
// Choice B: full replacement); the customer picks exactly one. The first one
// turns the estimate into Choices mode (job.estimate_mode = 'multi') and the
// current scope becomes Choice A, so nothing already written is left behind.
// Options are add-ons the customer can combine, on top of whichever scope is
// chosen.
export default function ScopeCard({ job, jobId, onSave }) {
  const [items, setItems] = useState(() => withLineIds(job.scope_items));
  const [aiOpen, setAiOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const optionsRef = useRef(null);
  const groupsRef = useRef(null);
  const mode = job.estimate_mode || 'single';
  const isLocked = !!job.estimate_groups_submitted_at;

  const append = newItems => setItems(prev => appendLines(prev, newItems));
  function save() { onSave({ scope_items: linesForSave(items) }); }
  const typed = items.filter(l => l.text.trim());

  async function saveTradeActions(tradeActions) {
    const { error } = await supabase.from('job_scope_actions').insert(tradeActions.map(a => ({ ...a, job_id: jobId })));
    if (error) { notify('Failed to save the generated trade actions: ' + error.message); return; }
    await flagScheduleStale(jobId);
  }

  async function backToSingle() {
    if (isLocked) return;
    if (!(await askConfirm('Go back to a single scope? Your Choices stay saved but the customer will no longer see them. The single scope becomes the estimate again.'))) return;
    await onSave({ estimate_mode: 'single' });
  }

  async function addVariation() {
    if (isLocked || busy) return;

    // Already using Choices: just add another one.
    if (mode === 'multi') {
      const label = (await askText('Name this Choice (e.g. "Choice C: Partial replacement"):'));
      if (!label || !label.trim()) return;
      await optionsRef.current?.addOption(label.trim());
      return;
    }

    // First Choice. The current scope becomes Choice A (unless Choices from an
    // earlier switch are still saved), then the new one is added.
    const label = (await askText('Name the new Choice (e.g. "Choice B: Full replacement").\n\nYour current scope becomes "Choice A" so the customer can pick between the two.'));
    if (!label || !label.trim()) return;
    setBusy(true);
    try {
      const { data: existing, error: existingError } = await supabase.from('estimate_scope_options').select('id').eq('job_id', jobId);
      if (existingError) throw existingError;
      const rows = [];
      if (!existing || existing.length === 0) {
        rows.push({
          job_id: jobId,
          label: 'Choice A',
          sort_order: 0,
          scope_items: linesForSave(items),
        });
      }
      // scope_items must be set explicitly: in a multi-row insert, PostgREST
      // fills any key missing from a row with null (not the column default),
      // and the column is NOT NULL.
      rows.push({ job_id: jobId, label: label.trim(), scope_items: [], sort_order: (existing?.length || 0) + rows.length });
      const { error: insertError } = await supabase.from('estimate_scope_options').insert(rows);
      if (insertError) throw insertError;
      await onSave({ estimate_mode: 'multi' });
    } catch (err) {
      notify('Could not add the Choice: ' + err.message);
    } finally {
      setBusy(false);
    }
  }

  function addAlternate() {
    groupsRef.current?.addGroup();
  }

  return (
    <>
      <div className="card">
        <div className="scope-card-head">
          <h3>Scope of work</h3>
          <div className="scope-card-actions">
            {mode === 'single' && (
              <div className="scope-card-actions-row">
                <AssemblyPicker align="right" onApply={append} />
                <button type="button" className="btn btn-sm" onClick={() => setAiOpen(o => !o)}>Generate scope with AI</button>
              </div>
            )}
            <div className="scope-card-actions-row">
              <button type="button" className="btn btn-sm btn-primary" onClick={addVariation} disabled={isLocked || busy}>+ Add Choice</button>
              <button type="button" className="btn btn-sm" onClick={addAlternate} disabled={isLocked}>+ Add Option</button>
            </div>
          </div>
        </div>

        <EstimateGuardrailBanner job={job} />

        {mode === 'single' ? (
          <>
            <AIScopeGenerator
              projectType={job.project_type}
              jobId={jobId}
              open={aiOpen}
              onOpenChange={setAiOpen}
              hideTrigger
              onGenerate={append}
              onTradeActions={saveTradeActions}
            />
            <VoiceScopeRecorder
              projectType={job.project_type}
              jobId={jobId}
              existingItems={typed.map(l => l.text)}
              onGenerate={append}
            />
            <ScopeLines lines={items} onChange={setItems} jobId={jobId} sourceKind="job" sourceId={jobId} disabled={false} />
            <div className="section-actions">
              <button className="btn btn-primary btn-sm" onClick={save}>Save scope</button>
            </div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginBottom: 14 }}>
              Two or more separate scopes for this project, each with its own scope of work and price. The customer picks exactly one, and only that one moves forward.
              {!isLocked && (
                <>
                  {' '}
                  <button type="button" onClick={backToSingle} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ink-soft)', textDecoration: 'underline', fontSize: 11.5, fontFamily: 'inherit' }}>
                    Use a single scope instead
                  </button>
                </>
              )}
            </div>
            <ScopeOptionsCard ref={optionsRef} job={job} jobId={jobId} />
          </>
        )}

        <EstimateGroupsCard ref={groupsRef} job={job} jobId={jobId} />
      </div>
    </>
  );
}
