// Changing when a job is billed. Pure.
const cents = v => Math.round(v * 100) / 100;

export const COMPLETION_LABEL = 'Payment due at completion';

// Paid invoices, ones with money moving against them and pay applications stay
// as they are.
export function canRework(invoice, payments = []) {
  return invoice.status !== 'paid' && invoice.retainage_percent == null
    && !payments.some(p => p.invoice_id === invoice.id && ['processing', 'succeeded'].includes(p.status));
}

// What it takes to bill everything still open as one invoice at completion.
export function singleInvoicePlan({ invoices = [], payments = [], contractPrice }) {
  if (!invoices.length) {
    const amount = cents(Number(contractPrice) || 0);
    return amount > 0 ? { create: true, amount, remove: [], sent: 0 } : null;
  }
  const open = invoices.filter(i => canRework(i, payments));
  if (!open.length) return null;
  if (open.length === 1 && String(open[0].description || '').includes(COMPLETION_LABEL)) return null;
  const keep = open[open.length - 1];
  return {
    keep,
    remove: open.slice(0, -1),
    amount: cents(open.reduce((sum, i) => sum + (Number(i.amount) || 0), 0)),
    sent: open.filter(i => i.status === 'sent').length,
    description: `Invoice ${invoices.length - open.length + 1}: ${COMPLETION_LABEL}`,
  };
}

// Where a job billed once at completion stands: null when it is not billed that
// way, otherwise 'unsent', 'sent' or 'paid' (paid once nothing is owed).
export function completionState(invoices = []) {
  const final = invoices.filter(i => String(i.description || '').includes(COMPLETION_LABEL));
  if (!final.length) return null;
  if (invoices.every(i => i.status === 'paid')) return 'paid';
  return final.some(i => (i.status || 'not_sent') === 'not_sent') ? 'unsent' : 'sent';
}
