'use client';
// Reads what the board, Today and the job page need. Tables that are not there
// yet (a migration not run) come back empty and are named in `missing`.
import { supabase } from './supabaseClient';
import { allRows } from './estimateBuilderData';

export async function loadBoard({ jobId } = {}) {
  const missing = [];
  const rows = async (name, make) => {
    try {
      return await allRows(make);
    } catch (err) {
      missing.push({ name, message: err.message });
      return [];
    }
  };
  const table = (name, columns, order = 'id') => rows(name, () => {
    let q = supabase.from(name).select(columns).order(order);
    if (jobId) q = q.eq(name === 'jobs' ? 'id' : 'job_id', jobId);
    return q;
  });
  const [jobs, financials, holds, questions, approvals, events, opens, invoices, selections, changeOrders, punch, reviews, snoozes, opportunities, settings] = await Promise.all([
    table('jobs', '*'),
    table('job_financials', 'job_id, contract_price, invoice_amount, invoice_status', 'job_id'),
    table('job_holds', '*', 'job_id'),
    table('job_questions', 'job_id, sender, message, response, read_at, created_at'),
    rows('estimate_approvals', () => {
      let q = supabase.from('estimate_approvals').select('job_id, approved_at').eq('status', 'active').order('job_id');
      if (jobId) q = q.eq('job_id', jobId);
      return q;
    }),
    table('schedule_events', 'job_id, event_type, event_date, event_time, description'),
    rows('estimate_engagement_events', () => {
      let q = supabase.from('estimate_engagement_events').select('job_id, session_key').eq('event', 'open').order('id');
      if (jobId) q = q.eq('job_id', jobId);
      return q;
    }),
    table('invoices', 'job_id, status, amount, sent_at, invoiced_at, paid_at, description'),
    table('material_selections', 'job_id, status, sent_at'),
    table('change_orders', 'job_id, amount, description, sent_at, declined_at, co_signatures, approved_at, created_at'),
    table('punch_items', 'job_id, kind, status, created_at'),
    table('reviews', 'job_id, status'),
    table('job_snoozes', '*', 'job_id'),
    jobId ? Promise.resolve([]) : rows('opportunities', () => supabase.from('opportunities').select('*').order('id')),
    supabase.from('app_settings').select('*').eq('id', 1).maybeSingle().then(r => r.data || {}),
  ]);
  if (missing.some(m => m.name === 'jobs')) throw new Error(missing.find(m => m.name === 'jobs').message);
  return {
    jobs, financials, holds, questions: questions.filter(q => q.sender !== 'admin'), approvals, events, opens,
    invoices, selections, changeOrders, punch, reviews, snoozes, opportunities, settings, missing,
  };
}

export async function snooze(jobId, ruleKey, until, by) {
  const { error } = await supabase.from('job_snoozes').upsert({ job_id: jobId, rule_key: ruleKey, until, created_by: by || null }, { onConflict: 'job_id,rule_key' });
  if (error) throw new Error(error.message);
}

export async function unsnooze(jobId, ruleKey) {
  const { error } = await supabase.from('job_snoozes').delete().eq('job_id', jobId).eq('rule_key', ruleKey);
  if (error) throw new Error(error.message);
}
