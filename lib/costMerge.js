// Cost, margin and sales tax live in the staff only estimate_costs table
// (migration 182). This lays those values back onto the rows they belong to,
// so the rest of the staff app can keep reading job.projected_cost and so on.
export const COST_FIELDS = [
  'estimate_margin_percent',
  'estimate_sales_tax_percent',
  'projected_cost',
  'estimate_base_projected_cost',
];

export function mergeCosts(rows, costRows) {
  const byId = new Map((costRows || []).map(c => [c.record_id, c]));
  return (rows || []).map(row => {
    const cost = byId.get(row.id);
    if (!cost) return row;
    const next = { ...row };
    for (const field of COST_FIELDS) {
      if (cost[field] !== null && cost[field] !== undefined) next[field] = cost[field];
    }
    return next;
  });
}
