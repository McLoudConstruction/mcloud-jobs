// Invoices, receipts and change orders as customers read them. One shape for
// the screen, the PDF and the receipt email.
import { companyProfile } from './companyProfile.js';
import { longDate } from './estimateModel.js';
import { formatMoney } from './paymentTerms.js';
import { buildProof } from './invoiceProof.js';

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const cents = v => Math.round(v * 100) / 100;
const text = v => String(v ?? '').trim();
export const dayLabel = value => (value ? longDate(String(value).slice(0, 10)) : '');
export { formatMoney };

export const METHOD_LABELS = { card_online: 'Card', card_keyed: 'Card', card_tap: 'Card', ach: 'Bank transfer' };

// Approved means a drawn owner signature (earlier change orders) or the
// typed name and checkbox approval (approved_at, migration 201).
export const isApprovedChange = co => (!!co?.co_signatures?.owner?.signature || !!co?.approved_at) && !co.declined_at;
export const isPendingChange = co => !!co?.sent_at && !co.declined_at && !isApprovedChange(co);
export const isMandatoryChange = co => !!co?.is_mandatory;
// Work is on hold until this one is approved.
export const isWorkStopped = co => !!co?.work_stopped && isPendingChange(co);
// Change orders signed on the earlier page keep that page.
export const isEarlierSignedChange = co => !!co?.co_signatures?.owner?.signature && co.co_signatures.owner.document_version !== 2;

export function projectMoney({ contractPrice, changeOrders = [], invoices = [] }) {
  const contract = cents(num(contractPrice));
  const approvedChanges = cents(changeOrders.filter(isApprovedChange).reduce((a, c) => a + num(c.amount), 0));
  const total = cents(contract + approvedChanges);
  const sent = invoices.filter(i => i.status !== 'not_sent');
  const billed = cents(sent.reduce((a, i) => a + num(i.amount), 0));
  const paid = cents(sent.filter(i => i.status === 'paid').reduce((a, i) => a + num(i.amount), 0));
  return { contract, approvedChanges, total, billed, paid, balance: cents(total - paid) };
}

function parties(job, settings) {
  return {
    company: companyProfile(settings || {}),
    number: text(job.project_number),
    projectAddress: text(job.project_address),
    client: {
      name: text(job.customer_name),
      contact: text(job.customer_contact),
      address: text(job.billing_address),
      email: text(job.billing_email || job.customer_email),
    },
  };
}

function paymentRow(p, invoices) {
  return {
    id: p.id,
    status: p.status,
    amount: num(p.amount_due),
    fee: num(p.fee_amount),
    charged: num(p.total_charged),
    method: METHOD_LABELS[p.payment_method] || 'Payment',
    date: p.succeeded_at || p.created_at,
    dateLabel: dayLabel(p.succeeded_at || p.created_at),
    invoiceId: p.invoice_id || null,
    invoiceLabel: text(invoices.find(i => i.id === p.invoice_id)?.description) || 'Invoice',
    failure: text(p.failure_reason),
  };
}

// invoice: a row from invoices, or null for the single invoice kept on the job.
export function buildInvoice({ job, invoice = null, invoices = [], payments = [], changeOrders = [], contractPrice, settings, proof = null }) {
  const single = !invoice;
  const row = invoice || { id: null, description: 'Invoice', amount: job.invoice_amount, status: job.invoice_status || 'not_sent', invoiced_at: job.invoiced_at };
  const ownPayments = payments.filter(p => (p.invoice_id || null) === row.id).map(p => paymentRow(p, invoices))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const paid = row.status === 'paid';
  const processing = !paid && ownPayments.some(p => p.status === 'processing');
  const amount = cents(num(row.amount));
  const retainage = row.retainage_percent != null && num(row.retainage_percent) > 0
    ? { percent: num(row.retainage_percent), held: num(row.retainage_held) } : null;
  const history = payments.filter(p => p.status === 'succeeded' || p.status === 'processing').map(p => paymentRow(p, invoices))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return {
    ...parties(job, settings),
    id: row.id,
    label: text(row.description) || 'Invoice',
    status: paid ? 'paid' : processing ? 'processing' : row.status === 'not_sent' ? 'draft' : 'due',
    statusLabel: paid ? 'Paid' : processing ? 'Payment processing' : row.status === 'not_sent' ? 'Not sent' : 'Due',
    dateLabel: dayLabel(row.invoiced_at || row.sent_at || row.created_at || new Date().toISOString()),
    paidLabel: dayLabel(row.paid_at),
    amount,
    amountDue: paid || processing ? 0 : amount,
    retainage,
    schedule: single ? (job.milestones || []).filter(m => text(m.desc)).map(m => ({ label: text(m.desc), amount: text(m.amount) })) : [],
    payments: ownPayments,
    history,
    commercial: job.project_type === 'commercial',
    proof: proof ? buildProof(proof.row, proof.photos) : null,
    money: single ? null : projectMoney({ contractPrice, changeOrders, invoices }),
  };
}

export function buildReceipt({ job, payment, invoices = [], settings }) {
  const p = paymentRow(payment, invoices);
  return { ...parties(job, settings), payment: p, receiptNumber: `R-${String(payment.id).slice(0, 8).toUpperCase()}` };
}

export function buildChangeOrder({ job, changeOrder, changeOrders = [], contractPrice, settings, approval = null }) {
  const others = changeOrders.filter(c => c.id !== changeOrder.id);
  const before = projectMoney({ contractPrice, changeOrders: others }).total;
  const amount = cents(num(changeOrder.amount));
  const signatures = changeOrder.co_signatures || {};
  const declined = !!changeOrder.declined_at;
  const approved = isApprovedChange(changeOrder);
  return {
    ...parties(job, settings),
    id: changeOrder.id,
    dateLabel: dayLabel(changeOrder.co_date),
    description: text(changeOrder.description),
    amount,
    before,
    after: cents(before + amount),
    approved,
    mandatory: !!changeOrder.is_mandatory,
    workStopped: !!changeOrder.work_stopped,
    approvedLabel: dayLabel(changeOrder.approved_at),
    approvedByName: text(changeOrder.approved_by_name),
    approval: approval ? { name: text(approval.typed_name), amount: cents(num(approval.amount_approved)), at: approval.approved_at, atLabel: dayLabel(approval.approved_at), ip: text(approval.ip_address), device: text(approval.user_agent) } : null,
    declined,
    declineReason: text(changeOrder.decline_reason),
    declinedLabel: dayLabel(changeOrder.declined_at),
    signatures: ['contractor', 'owner'].map(role => signatures[role]?.signature
      ? { role: role === 'owner' ? 'Customer' : 'Contractor', name: text(signatures[role].name), dateLabel: dayLabel(signatures[role].date), image: signatures[role].signature }
      : null).filter(Boolean),
  };
}

export const CHANGE_ORDER_TERMS = 'This change order modifies the original scope of work and contract price. Approval, by signature or by typing your name and confirming, confirms acceptance of the additional cost and any related schedule impact.';

export const signedMoney = v => (v < 0 ? `-${formatMoney(Math.abs(v))}` : `+${formatMoney(v)}`);
