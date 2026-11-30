// The receipt a customer gets when a payment succeeds. Server only.
import { buildReceipt, formatMoney } from './billing';
import { renderReceiptPdf, receiptPdfName } from './pdf/billingPdf';
import { brandEmail, SITE_URL } from './brand/email';
import { sendMail } from './sendMail';
import { jobGreeting } from './names';

export function receiptEmail(data, greeting) {
  const p = data.payment;
  const first = greeting || data.client.contact || data.client.name || '';
  const rows = [['Receipt', data.receiptNumber], ['Date', p.dateLabel], ['For', p.invoiceLabel], ['Amount', formatMoney(p.amount)]];
  if (p.fee > 0) rows.push(['Card processing fee', formatMoney(p.fee)]);
  rows.push(['Total paid', formatMoney(p.charged)], ['Paid by', p.method]);
  const { html, text } = brandEmail({
    title: 'Payment received',
    paragraphs: [`${first ? `${first}, ` : ''}thank you. We received your payment for project ${data.number}. Your receipt is attached.`],
    rows,
    cta: { label: 'View your invoices', url: `${SITE_URL}/customerportal/invoices` },
  });
  return { subject: `Receipt for your payment of ${formatMoney(p.charged)}`, html, text };
}

export async function sendPaymentReceipt(admin, payment) {
  const [{ data: job }, { data: invoices }, { data: settings }] = await Promise.all([
    admin.from('jobs').select('*').eq('id', payment.job_id).maybeSingle(),
    admin.from('invoices').select('*').eq('job_id', payment.job_id),
    admin.from('app_settings').select('*').eq('id', 1).maybeSingle(),
  ]);
  const to = job?.billing_email || job?.customer_email;
  if (!to) return false;
  const data = buildReceipt({ job, payment, invoices: invoices || [], settings: settings || {} });
  const bytes = await renderReceiptPdf(data);
  await sendMail({
    to,
    ...receiptEmail(data, jobGreeting(job, '')),
    attachmentBase64: Buffer.from(bytes).toString('base64'),
    attachmentFilename: receiptPdfName(data),
    jobId: payment.job_id,
  });
  // Recorded once migration 188 has been run. A failure here changes nothing.
  await admin.from('payments').update({ receipt_sent_at: new Date().toISOString() }).eq('id', payment.id);
  return true;
}
