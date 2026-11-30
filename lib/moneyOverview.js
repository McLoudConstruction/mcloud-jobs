// The Money overview: this year's totals, month by month, and one line per job.
// Pure, so both layouts count the same way.
const n = v => Number(v) || 0;
const sum = (rows, pick) => rows.reduce((s, r) => s + n(pick(r)), 0);
const inYear = (v, year) => !!v && new Date(v).getFullYear() === year;
const WON = ['approved', 'scheduled', 'active', 'completed', 'invoiced', 'paid'];

export function moneyOverview({ jobs = [], jobCosts = [], workOrders = [], businessExpenses = [], receipts = [], draws = [] }, now = new Date()) {
  const year = now.getFullYear();
  const jobsWithDraws = new Set(draws.map(d => d.job_id));
  const single = jobs.filter(j => !jobsWithDraws.has(j.id));
  // Cash in: paid single invoices and paid draws.
  const cashIn = [
    ...single.filter(j => j.invoice_status === 'paid').map(j => ({ at: j.invoiced_at, amount: j.invoice_amount })),
    ...draws.filter(d => d.status === 'paid').map(d => ({ at: d.paid_at, amount: d.amount })),
  ].filter(r => inYear(r.at, year));
  // Revenue: the contract price in the month the job was approved.
  const sold = jobs.filter(j => inYear(j.approved_at, year)).map(j => ({ at: j.approved_at, amount: j.contract_price }));

  const month = now.getMonth();
  const months = Array.from({ length: 12 }, (_, i) => ({
    key: i,
    label: new Date(2000, i, 1).toLocaleDateString('en-US', { month: 'short' }),
    revenue: sum(sold.filter(r => new Date(r.at).getMonth() === i), r => r.amount),
    income: sum(cashIn.filter(r => new Date(r.at).getMonth() === i), r => r.amount),
  }));

  const incomeYtd = sum(cashIn, r => r.amount);
  const actualCosts = sum(jobCosts.filter(c => c.status === 'actual'), c => c.amount);
  const committedCosts = sum(jobCosts.filter(c => c.status === 'committed'), c => c.amount);
  const openAP = sum(workOrders.filter(w => w.status !== 'paid'), w => w.invoiced_amount ?? w.amount)
    + sum(businessExpenses.filter(b => b.payment_status === 'unpaid'), b => b.amount)
    + sum(receipts.filter(r => r.payment_status === 'unpaid'), r => r.amount);
  const openAR = sum(single.filter(j => j.invoice_status === 'sent'), j => j.invoice_amount)
    + sum(draws.filter(d => d.status === 'sent'), d => d.amount);

  const rows = jobs.map(j => {
    const costs = jobCosts.filter(c => c.job_id === j.id);
    const actual = sum(costs.filter(c => c.status === 'actual'), c => c.amount);
    const committed = sum(costs.filter(c => c.status === 'committed'), c => c.amount);
    const total = actual + committed;
    const price = j.contract_price != null ? n(j.contract_price) : null;
    const margin = price != null ? price - total : null;
    const marginPercent = margin != null && price ? (margin / price) * 100 : null;
    const projectedMargin = price != null && j.projected_cost != null ? price - n(j.projected_cost) : null;
    const projectedMarginPercent = projectedMargin != null && price ? (projectedMargin / price) * 100 : null;
    const own = draws.filter(d => d.job_id === j.id);
    const billed = own.length ? sum(own.filter(d => ['sent', 'paid'].includes(d.status)), d => d.amount) : ['sent', 'paid'].includes(j.invoice_status) ? n(j.invoice_amount) : 0;
    const collected = own.length ? sum(own.filter(d => d.status === 'paid'), d => d.amount) : j.invoice_status === 'paid' ? n(j.invoice_amount) : 0;
    const won = !!j.approved_at || WON.includes(j.stage);
    return { ...j, price, actual, committed, total, margin, marginPercent, projectedMargin, projectedMarginPercent, billed, collected, won };
  })
    // Only jobs with money on them. A lost job stays only if money moved.
    .filter(r => (r.stage === 'lost' ? r.total > 0 || r.billed > 0 : r.total > 0 || r.price || r.billed > 0))
    .sort((a, b) => b.billed - a.billed || n(b.price) - n(a.price));

  const withCosts = rows.filter(r => r.won && r.total > 0 && r.price);
  const totals = {
    contract: sum(rows.filter(r => r.won), r => r.price),
    billed: sum(rows, r => r.billed),
    collected: sum(rows, r => r.collected),
    costs: sum(rows, r => r.total),
    // Margin only counts jobs that have both a price and costs logged.
    marginPercent: withCosts.length ? (sum(withCosts, r => r.margin) / sum(withCosts, r => r.price)) * 100 : null,
  };

  return {
    year, months, rows, totals,
    revenueYtd: sum(sold, r => r.amount),
    revenueMtd: sum(sold.filter(r => new Date(r.at).getMonth() === month), r => r.amount),
    incomeYtd,
    incomeMtd: sum(cashIn.filter(r => new Date(r.at).getMonth() === month), r => r.amount),
    actualCosts, committedCosts, openAP, openAR,
    grossProfit: incomeYtd - actualCosts,
  };
}
