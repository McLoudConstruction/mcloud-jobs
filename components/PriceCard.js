'use client';
import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSettings } from '../lib/useSettings';
import { effectiveTerms, toMilestones } from '../lib/paymentTerms';
import { estimateSummary, initialSelection } from '../lib/estimateModel';
import { askConfirm } from '../lib/dialogs';

export default function PriceCard({ job, jobId, onSave }) {
  const { settings } = useSettings();
  const [milestones, setMilestones] = useState(job.milestones || []);
  const [filling, setFilling] = useState(false);

  function add() { setMilestones(prev => [...prev, { desc: '', amount: '' }]); }
  function update(i, field, v) { setMilestones(prev => prev.map((m, idx) => idx === i ? { ...m, [field]: v } : m)); }
  function remove(i) { setMilestones(prev => prev.filter((_, idx) => idx !== i)); }
  function save() {
    onSave({ milestones });
  }

  // Dollar amounts when the total is known, percentages while the customer
  // still has Choices or Options to pick.
  async function fillFromTerms() {
    if (milestones.length && !(await askConfirm('Replace the milestones below with the ones from the payment terms?'))) return;
    setFilling(true);
    const [{ data: choices }, { data: groups }] = await Promise.all([
      supabase.from('estimate_scope_options').select('*').eq('job_id', jobId),
      supabase.from('estimate_groups').select('*').eq('job_id', jobId),
    ]);
    const open = !job.estimate_groups_submitted_at && (job.estimate_mode === 'multi' || (groups || []).length > 0);
    const selection = initialSelection({ job, choices, groups });
    const total = open ? 0 : estimateSummary({ job, choices, groups, settings, contractPrice: job.contract_price, ...selection }).total;
    const done = !!job.estimate_groups_submitted_at;
    setMilestones(toMilestones(effectiveTerms(job, settings).terms, done ? Number(job.contract_price) || 0 : total));
    setFilling(false);
  }

  return (
    <div className="card">
      <h3>Payment Schedule</h3>
      <label>Payment milestones</label>
      {milestones.length === 0 && <div className="empty-state">No milestones yet. The payment terms from the Scope page are used on the estimate.</div>}
      {milestones.map((m, i) => (
        <div className="list-row" key={i}>
          <textarea value={m.desc} onChange={e => update(i, 'desc', e.target.value)} placeholder="e.g. Due upon substantial completion" />
          <input className="amount" value={m.amount} onChange={e => update(i, 'amount', e.target.value)} placeholder="$ or %" />
          <button className="row-remove" onClick={() => remove(i)}>×</button>
        </div>
      ))}
      <div className="section-actions">
        <button className="btn btn-sm" onClick={add}>+ Add milestone</button>
        <button className="btn btn-sm" onClick={fillFromTerms} disabled={filling}>Fill from payment terms</button>
        <button className="btn btn-primary btn-sm" onClick={save}>Save</button>
      </div>
    </div>
  );
}
