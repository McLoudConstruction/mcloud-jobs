// The extra things shown on the portal Home timeline beside documents and
// invoices: the estimate approval, payments, key dates, punch list and warranty.
const money = n => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = v => String(v || '').slice(0, 10);
const CUSTOMER_ITEM_STATUS = {
  open: 'received', in_progress: 'being worked on', resolved: 'marked complete, please confirm', verified: 'confirmed complete', declined: 'not covered',
};

export function timelineExtras({ job, approval = null, payments = [], punchItems = [], warranty = null, today = new Date().toISOString().slice(0, 10) }) {
  const entries = [];
  if (approval?.approved_at) {
    entries.push({ id: 'approval', at: approval.approved_at, label: 'You approved your estimate', href: `/jobs/${job.id}/proposal?view=document` });
  }
  for (const p of payments) {
    if (!['succeeded', 'processing'].includes(p.status)) continue;
    entries.push({
      id: `payment-${p.id}`,
      at: p.succeeded_at || p.created_at,
      label: `${p.status === 'succeeded' ? 'Payment received' : 'Payment processing'}: ${money(p.amount_due)}`,
      href: p.invoice_id ? `/jobs/${job.id}/invoices/${p.invoice_id}` : `/jobs/${job.id}/invoice`,
    });
  }
  const dates = [['start', job.scheduled_start_date, 'Work is scheduled to start'], ['end', job.scheduled_end_date, 'Estimated completion']];
  for (const [key, value, label] of dates) {
    if (!value) continue;
    const upcoming = day(value) >= today;
    // A past completion estimate says nothing, so only the start stays in the history.
    if (!upcoming && key === 'end') continue;
    entries.push({ id: `schedule-${key}`, at: value, label: upcoming ? label : 'Work started', href: '/customerportal/schedule', upcoming });
  }
  for (const item of punchItems) {
    entries.push({
      id: `punch-${item.id}`,
      at: item.resolved_at || item.created_at,
      label: `${item.kind === 'warranty' ? 'Warranty request' : 'Punch list'}: ${item.title} (${CUSTOMER_ITEM_STATUS[item.status] || 'open'})`,
      href: '/customerportal/warranty',
      needsAction: item.status === 'resolved',
    });
  }
  if (warranty?.start_date) {
    entries.push({ id: 'warranty', at: warranty.start_date, label: `Your warranty began${warranty.end_date ? `, covered through ${new Date(`${day(warranty.end_date)}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}` : ''}`, href: '/customerportal/warranty' });
  }
  return entries;
}
