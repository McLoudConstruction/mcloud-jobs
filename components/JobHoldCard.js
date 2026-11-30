'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useJobHoldOn } from '../lib/useJobHold';
import { holdProblem } from '../lib/completed';
import { isoDay, longDate } from '../lib/estimateModel';

// Put a job on hold with a reason and a follow up date. Staff only.
export default function JobHoldCard({ jobId, session }) {
  const on = useJobHoldOn(!!session);
  const [hold, setHold] = useState(undefined);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ reason: '', followUpOn: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const today = isoDay(new Date().toISOString(), 'America/Chicago');

  const load = useCallback(async () => {
    const { data, error: readError } = await supabase.from('job_holds').select('*').eq('job_id', jobId).maybeSingle();
    if (readError) { setError(readError.message); setHold(null); return; }
    setHold(data || null);
  }, [jobId]);

  useEffect(() => { if (on) load(); }, [on, load]);

  if (!on || hold === undefined) return null;

  function start() {
    setError('');
    setDraft({ reason: hold?.reason || '', followUpOn: hold?.follow_up_on || '' });
    setEditing(true);
  }

  async function save(e) {
    e.preventDefault();
    const problem = holdProblem(draft, today);
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    const { error: saveError } = await supabase.from('job_holds').upsert({
      job_id: jobId, reason: draft.reason.trim(), follow_up_on: draft.followUpOn,
      reminded_on: draft.followUpOn === hold?.follow_up_on ? hold.reminded_on : null,
      created_by: session?.user?.email || null,
    }, { onConflict: 'job_id' });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setEditing(false);
    load();
  }

  async function release() {
    setBusy(true); setError('');
    const { error: deleteError } = await supabase.from('job_holds').delete().eq('job_id', jobId);
    setBusy(false);
    if (deleteError) { setError(deleteError.message); return; }
    setEditing(false);
    load();
  }

  if (editing) {
    return (
      <form className="card" onSubmit={save}>
        <h3>On hold</h3>
        <label htmlFor="hold-reason">Reason</label>
        <input id="hold-reason" value={draft.reason} maxLength={500} onChange={e => setDraft({ ...draft, reason: e.target.value })} />
        <label htmlFor="hold-date">Follow up on</label>
        <input id="hold-date" type="date" min={today} value={draft.followUpOn} onChange={e => setDraft({ ...draft, followUpOn: e.target.value })} />
        <div className="eb-sub">Automatic estimate follow ups stop while the job is on hold. You get a reminder on this date.</div>
        {error && <div className="error-text">{error}</div>}
        <div className="section-actions">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Saving…' : 'Save hold'}</button>
          <button type="button" className="btn btn-sm" onClick={() => { setEditing(false); setError(''); }}>Cancel</button>
        </div>
      </form>
    );
  }

  if (!hold) {
    return (
      <div className="section-actions" style={{ margin: '0 0 12px' }}>
        <button type="button" className="btn btn-sm" onClick={start}>Put on hold</button>
        {error && <span className="error-text">{error}</span>}
      </div>
    );
  }

  return (
    <div className="eb-banner" role="status">
      <b>On hold.</b> {hold.reason}
      <div>Follow up {longDate(hold.follow_up_on)}{hold.follow_up_on <= today ? ' (due)' : ''}</div>
      {error && <div className="error-text">{error}</div>}
      <div className="eb-actions">
        <button type="button" className="btn btn-sm" onClick={start}>Change</button>
        <button type="button" className="btn btn-sm" onClick={release} disabled={busy}>Take off hold</button>
      </div>
    </div>
  );
}
