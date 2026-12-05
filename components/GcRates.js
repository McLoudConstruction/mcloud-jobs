'use client';
// Your rates for the general conditions checklist.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

const BASIS = { per_job: 'once per job', per_day: 'per work day', per_week: 'per work week', per_days: 'every so many work days' };

export default function GcRates() {
  const [rules, setRules] = useState(null);
  const [problem, setProblem] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('gc_rules').select('*').order('sort_order');
    // Hidden until migration 207 has been run.
    if (!error) setRules(data);
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!rules?.length) return null;

  async function save(key, patch) {
    const { error } = await supabase.from('gc_rules').update(patch).eq('key', key);
    setProblem(error ? error.message : '');
    await load();
  }
  // Blank clears the value; anything that is not a number is ignored.
  const number = (rule, field, raw, whole) => {
    const text = raw.replace(/[$,\s]/g, '');
    const n = text === '' ? null : Number(text);
    if (n !== null && (!Number.isFinite(n) || n < 0 || (whole && (!Number.isInteger(n) || n < 1)))) return;
    if (n !== (rule[field] === null ? null : Number(rule[field]))) save(rule.key, { [field]: n });
  };

  return (
    <div className="set-sub">
      <h4>Rates</h4>
      <div className="eb-sub">Your cost for each line of the checklist. A blank rate is filled by the first cost you type on an estimate. Rates save when you leave a field.</div>
      {rules.map(r => (
        <div key={r.key} className="kit-cost">
          <b>{r.label}</b>
          <span className="eb-sub">{BASIS[r.basis]}</span>
          {r.basis === 'per_days' && (
            <input key={`d-${r.every_days}`} aria-label={`${r.label}, work days for each`} inputMode="numeric" style={{ width: 70 }} defaultValue={r.every_days ?? ''} onBlur={e => number(r, 'every_days', e.target.value, true)} />
          )}
          <input key={`r-${r.rate}`} aria-label={`${r.label}, your cost${r.unit ? ` per ${r.unit}` : ''}`} placeholder="Your cost" inputMode="decimal" style={{ width: 110 }} defaultValue={r.rate ?? ''} onBlur={e => number(r, 'rate', e.target.value)} />
          <span className="eb-sub" style={{ width: 40 }}>{r.unit ? `/ ${r.unit}` : ''}</span>
          <label className="pb-check"><input type="checkbox" checked={r.default_on} onChange={e => save(r.key, { default_on: e.target.checked })} /> Starts ticked</label>
        </div>
      ))}
      {problem && <div role="alert" className="error-text">{problem}</div>}
    </div>
  );
}
