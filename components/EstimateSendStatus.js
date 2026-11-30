'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { followupList, sendWindow, usesSchedule } from '../lib/followupRun';
import { respondedJobs } from '../lib/followupResponses';
import { longDate, isSigned } from '../lib/estimateModel';
import { isSentOutside } from '../lib/outsideContract';

// After an estimate is sent: how long it stands and which follow ups are coming.
// Shows nothing until the new follow ups are switched on.
export default function EstimateSendStatus({ job }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data: settings } = await supabase.from('app_settings').select('*').eq('id', 1).maybeSingle();
    if (!settings?.feature_followup_schedule || !job?.proposal_sent_at || isSentOutside(job)) { setInfo(null); return; }
    const { data: state, error: stateError } = await supabase.from('estimate_followups').select('*').eq('job_id', job.id).maybeSingle();
    if (stateError) { setError(stateError.message); return; }
    let responded = false;
    try { responded = (await respondedJobs(supabase, [job])).has(job.id); } catch (err) { setError(err.message); }
    setInfo({ settings, state, responded });
  }, [job]);

  useEffect(() => { load(); }, [load]);

  if (!info) return error ? <div className="card error-text">{error}</div> : null;
  const { settings, state, responded } = info;
  const window = sendWindow(job, settings);
  const scheduled = usesSchedule(job, settings);
  const closed = isSigned(job) || job.estimate_groups_submitted_at;
  const lost = job.stage === 'lost';

  async function setPaused(paused) {
    setError('');
    // Show the choice right away; the reload puts it back if saving failed.
    setInfo(current => current && { ...current, state: { ...current.state, paused } });
    const { error: saveError } = await supabase.from('estimate_followups').upsert({ job_id: job.id, paused, updated_at: new Date().toISOString() }, { onConflict: 'job_id' });
    if (saveError) setError(saveError.message);
    load();
  }

  return (
    <div className="card">
      <h3>After sending</h3>
      <div style={{ fontSize: 13 }}>
        Sent {longDate(window.sentOn)}. {window.state === 'open' ? `Valid through ${longDate(window.validThrough)}.` : ''}
      </div>
      {window.state !== 'open' && !closed && (
        <div className="eb-banner">
          Expired {longDate(window.validThrough)}. The customer can still read it, and approval is off.
          {window.state === 'closed' ? ' The 90 day link period has ended.' : ` Links close ${longDate(window.viewableThrough)}.`}
        </div>
      )}
      {!scheduled && <div className="eb-sub">Sent before the new follow ups were switched on, so the earlier reminders apply.</div>}
      {scheduled && !closed && !lost && (
        <>
          {responded ? (
            <div className="eb-sub">The customer has responded, so follow ups have stopped.</div>
          ) : (
            <ul className="eb-list">
              {followupList({ job, settings, state }).map(f => (
                <li key={f.day}>Day {f.day}, {longDate(f.dueOn)}: {f.status === 'done' ? 'sent or skipped' : state?.paused ? 'paused' : f.status === 'passed' ? 'due at the next morning run' : 'scheduled'}</li>
              ))}
            </ul>
          )}
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400, margin: 0, minHeight: 44 }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={!!state?.paused} onChange={e => setPaused(e.target.checked)} />
            Pause follow ups for this estimate
          </label>
        </>
      )}
      {error && <div className="error-text">{error}</div>}
    </div>
  );
}
