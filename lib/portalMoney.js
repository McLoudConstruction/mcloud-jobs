// The Money tab's numbers. Pure so the totals are testable.
// Draws a customer may see have been sent; unsent ones are office prep.
import { isApprovedChange, isPendingChange } from './billing.js';

const cents = n => Math.round((Number(n) || 0) * 100) / 100;

// job: customer_portal_jobs() row (contract_price, invoice_amount, invoice_status).
export function moneySummary({ job, invoices = [], changeOrders = [] }) {
  let draws = invoices.filter(d => d.status !== 'not_sent').map(d => ({ id: d.id, label: d.description || 'Payment', amount: cents(d.amount), status: d.status, kind: 'draw' }));
  // A job with one invoice instead of draws.
  if (!draws.length && job?.invoice_amount && job.invoice_status && job.invoice_status !== 'not_sent') {
    draws = [{ id: null, label: 'Invoice', amount: cents(job.invoice_amount), status: job.invoice_status, kind: 'single' }];
  }
  const approved = changeOrders.filter(isApprovedChange);
  const waiting = changeOrders.filter(isPendingChange);
  const changes = approved.reduce((a, c) => a + (Number(c.amount) || 0), 0);
  const base = Number(job?.contract_price) || 0;
  const total = cents(base + changes);
  const paid = cents(draws.filter(d => d.status === 'paid').reduce((a, d) => a + d.amount, 0));
  const dueNow = cents(draws.filter(d => d.status === 'sent').reduce((a, d) => a + d.amount, 0));
  return {
    contractTotal: total, approvedChanges: cents(changes), paid, dueNow,
    percentPaid: total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0,
    draws, due: draws.filter(d => d.status === 'sent'), receipts: draws.filter(d => d.status === 'paid'),
    waitingChanges: waiting, approvedChangeList: approved,
  };
}
