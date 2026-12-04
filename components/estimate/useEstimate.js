'use client';
// Loads an estimate for a signed in person and saves their picks.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { loadEstimate } from '../../lib/estimateLoad';
import { isSigned } from '../../lib/estimateModel';
import { approvedSource } from '../../lib/approval';
import { applyPick } from '../../lib/estimateScopes';

export default function useEstimate({ jobId, proposalId = null, enabled }) {
  const [state, setState] = useState({ loading: true, job: null, proposal: null, doc: null, approval: null, legacy: false, error: '' });
  const request = useRef(0);

  const load = useCallback(async () => {
    const mine = ++request.current;
    try {
      const [{ data: job, error }, { data: money }, proposalResult, approvalResult] = await Promise.all([
        supabase.from('jobs').select('*').eq('id', jobId).maybeSingle(),
        supabase.from('job_financials').select('contract_price, invoice_amount, invoice_status').eq('job_id', jobId).maybeSingle(),
        proposalId ? supabase.from('proposals').select('*').eq('id', proposalId).eq('job_id', jobId).maybeSingle() : Promise.resolve({ data: null }),
        // Comes back empty until migration 187 has been run.
        supabase.from('estimate_approvals').select('*').eq('job_id', jobId).eq('status', 'active').maybeSingle(),
      ]);
      if (error) throw new Error(error.message);
      const proposal = proposalResult.data;
      if (!job || (proposalId && !proposal)) throw new Error('This estimate could not be found.');
      const merged = { ...job, ...money };
      const approval = approvalResult.data || null;
      // Anything signed without an approval keeps the document it was signed as.
      if (isSigned(merged) && !approval) {
        if (mine === request.current) setState({ loading: false, job: merged, proposal, doc: null, approval, legacy: true, error: '' });
        return;
      }
      const [{ data: materialRows }, { data: preparer }] = await Promise.all([
        supabase.rpc('get_job_material_photos', { target_job_id: jobId }),
        supabase.rpc('get_estimate_preparer', { target_job_id: jobId }),
      ]);
      // An approved estimate shows what was recorded at approval, whatever the
      // job says now.
      const shown = approval ? approvedSource(merged, approval) : { job: merged, contractPrice: money?.contract_price, proposal };
      const doc = await loadEstimate(supabase, { ...shown, materialRows: materialRows || [], preparer: preparer?.[0] || null });
      if (mine === request.current) setState({ loading: false, job: merged, proposal, doc, approval, legacy: false, error: '' });
    } catch (err) {
      if (mine === request.current) setState(prev => ({ ...prev, loading: false, error: err.message }));
    }
  }, [jobId, proposalId]);

  useEffect(() => {
    if (!enabled) return undefined;
    load();
    let timer = null;
    const soon = () => { clearTimeout(timer); timer = setTimeout(load, 600); };
    const channel = supabase.channel(`estimate-view-${jobId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estimate_groups', filter: `job_id=eq.${jobId}` }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estimate_scope_options', filter: `job_id=eq.${jobId}` }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estimate_scopes', filter: `job_id=eq.${jobId}` }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estimate_bundles', filter: `job_id=eq.${jobId}` }, soon)
      .subscribe();
    return () => { clearTimeout(timer); supabase.removeChannel(channel); };
  }, [enabled, jobId, load]);

  return { ...state, reload: load };
}

// The picks shown on screen. When "save" is on, each change is written with
// the same database functions the estimate has always used.
export function useSelection({ doc, jobId, save, onSubmitted }) {
  const [choiceId, setChoiceId] = useState(null);
  const [optionIds, setOptionIds] = useState([]);
  const [savedChoiceId, setSavedChoiceId] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!doc) return;
    setSavedChoiceId(doc.selection.savedChoiceId);
    setChoiceId(prev => (save ? doc.selection.savedChoiceId : prev) || doc.selection.choiceId);
    if (save) setOptionIds(doc.selection.optionIds);
    else setOptionIds(prev => (prev.length ? prev : doc.selection.optionIds));
  }, [doc, save]);

  async function pickChoice(id) {
    setError('');
    if (!save) { setChoiceId(id); return; }
    setBusy(id);
    const { error: failed } = await supabase.rpc('pick_scope_option', { target_job_id: jobId, target_option_id: id });
    setBusy(null);
    if (failed) { setError(failed.message); return; }
    setChoiceId(id);
    setSavedChoiceId(id);
  }

  async function toggleOption(id, include) {
    setError('');
    let before = null;
    setOptionIds(prev => {
      before = prev;
      if (doc?.scopes) return applyPick(doc.options, prev, id, include);
      return include ? [...new Set([...prev, id])] : prev.filter(x => x !== id);
    });
    if (!save) return;
    setBusy(id);
    const { error: failed } = await supabase.rpc('toggle_estimate_alternate', { target_group_id: id, include_it: include });
    setBusy(null);
    if (failed) { if (before) setOptionIds(before); setError(failed.message); }
  }

  async function submit() {
    setError('');
    setBusy('submit');
    const { error: failed } = await supabase.rpc('submit_estimate_groups', { target_job_id: jobId });
    setBusy(null);
    if (failed) { setError(failed.message); return false; }
    await onSubmitted?.();
    return true;
  }

  return { choiceId, optionIds, savedChoiceId, busy, error, pickChoice, toggleOption, submit };
}
