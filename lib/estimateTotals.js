// Cost totals for whatever is being priced: the job, one Choice, or one Option.
export const lineTotal = it => (Number(it.quantity) || 0) * (Number(it.unit_price) || 0);

const sum = list => list.reduce((s, it) => s + lineTotal(it), 0);

export const COST_TYPE_KEYS = ['subcontractor', 'labor', 'supervision'];

export function costSummary(items) {
  const materialItems = items.filter(it => it.category !== 'labor');
  const laborItems = items.filter(it => it.category === 'labor');
  const costByType = Object.fromEntries(COST_TYPE_KEYS.map(type => [type, sum(laborItems.filter(it => (it.cost_type || 'subcontractor') === type))]));
  return { materialItems, laborItems, materialSubtotal: sum(materialItems), laborSubtotal: sum(laborItems), costByType };
}
