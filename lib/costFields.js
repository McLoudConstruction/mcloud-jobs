import { supabase } from './supabaseClient';
import { mergeCosts } from './costMerge';

// kind: 'job' | 'scope_option' | 'estimate_group'.
// Customers get no rows back (row level security), and before migration 182
// the table does not exist. Both cases return the rows unchanged.
export async function attachCosts(kind, rows) {
  if (!rows || rows.length === 0) return rows || [];
  let query = supabase.from('estimate_costs').select('*').eq('record_type', kind);
  // A long list of ids would overflow the request URL, so read them all.
  if (rows.length <= 60) query = query.in('record_id', rows.map(r => r.id));
  else query = query.limit(10000);
  const { data, error } = await query;
  if (error || !data) return rows;
  return mergeCosts(rows, data);
}

export async function attachCost(kind, row) {
  if (!row) return row;
  const [merged] = await attachCosts(kind, [row]);
  return merged;
}
