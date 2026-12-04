// Reopens an estimate the customer has submitted, so it can be revised. The
// scope and price go back to what they were before the submit.
import { supabase } from './supabaseClient';
import { loadBuilder } from './estimateBuilderData';

const must = ({ error }) => { if (error) throw error; };

export async function unlockEstimate(jobId) {
  const { job } = await loadBuilder(jobId);
  // Take out the work that submit copied into the job.
  must(await supabase.from('job_scope_actions').delete().eq('job_id', jobId).not('merged_from_group_id', 'is', null));
  must(await supabase.from('job_estimate_items').delete().eq('job_id', jobId).not('merged_from_group_id', 'is', null));
  // The price goes back first, so General Conditions is figured on it.
  if (job.estimate_base_price != null) {
    must(await supabase.from('job_financials').update({ contract_price: job.estimate_base_price }).eq('job_id', jobId));
  }
  const patch = { estimate_groups_submitted_at: null, selected_scope_option_id: null, estimate_base_scope_items: null, estimate_base_price: null };
  if (job.estimate_base_scope_items != null) patch.scope_items = job.estimate_base_scope_items;
  if (job.estimate_base_projected_cost != null) patch.projected_cost = job.estimate_base_projected_cost;
  if (job.estimate_base_projected_cost !== undefined) patch.estimate_base_projected_cost = null;
  if (job.estimate_savings !== undefined) patch.estimate_savings = null;
  must(await supabase.from('jobs').update(patch).eq('id', jobId));
}
