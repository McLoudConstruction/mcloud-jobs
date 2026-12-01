// Invoice, receipt and change order PDFs, on the same printed page as the
// estimate.
import { createShell, PAGE, WIDTH, COLOR } from './shell.js';
import { drawTable, drawTotal } from './table.js';
import { formatMoney as money, signedMoney, CHANGE_ORDER_TERMS } from '../billing.js';

const slug = v => String(v || '').replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-|-$/g, '');

function twoCols(shell, rows) {
  const columns = [
    { key: 'what', label: rows.head?.[0] || 'Description', x: PAGE.left + 8, width: 380 },
    { key: 'amount', label: rows.head?.[1] || 'Amount', x: PAGE.right - 128, width: 120, align: 'right' },
  ];
  drawTable(shell, columns, rows.map(([what, amount, detail]) => ({
    cells: {
      what: [{ text: what, font: shell.fonts.bodyBold }, detail ? { text: detail, size: 7.4, color: COLOR.muted } : null],
      amount: { text: amount, font: shell.fonts.mono },
    },
  })));
}

function block(shell, label, lines) {
  shell.ensure(20 + lines.length * 13);
  shell.label(label);
  shell.y += 16;
  for (const line of lines.filter(Boolean)) shell.paragraph(line, { size: 9 });
  shell.gap(14);
}

function start(data, heading, title, number, meta) {
  return createShell({ title, heading, number, company: data.company, meta, continuationMeta: meta });
}

const clientLines = data => [data.client.name, data.client.contact !== data.client.name ? data.client.contact : '', data.client.address, data.client.email];

export async function renderInvoicePdf(data) {
  const shell = await start(data, 'INVOICE', `${data.label} ${data.number}`, data.number, [['Project', data.number || 'Draft'], ['Date', data.dateLabel]]);
  block(shell, 'Bill to', clientLines(data));
  if (data.projectAddress) block(shell, 'Project address', [data.projectAddress]);
  twoCols(shell, [[data.label, money(data.amount), data.retainage ? `${data.retainage.percent}% retainage applies${data.retainage.held ? `, ${money(data.retainage.held)} held` : ''}` : '']]);
  drawTotal(shell, data.status === 'paid' ? 'Paid in full' : data.status === 'processing' ? 'Payment processing' : 'Amount due', money(data.status === 'paid' ? data.amount : data.status === 'processing' ? data.amount : data.amountDue || data.amount));
  shell.gap(16);
  if (data.schedule.length) {
    const rows = data.schedule.map(s => [s.label, s.amount]);
    rows.head = ['Payment schedule', 'Amount'];
    twoCols(shell, rows);
    shell.gap(16);
  }
  const paid = data.history;
  if (paid.length) {
    const rows = paid.map(p => [`${p.dateLabel}, ${p.method.toLowerCase()}`, money(p.amount), `${p.invoiceLabel}${p.status === 'processing' ? ' (processing)' : ''}`]);
    rows.head = ['Payment history', 'Amount'];
    twoCols(shell, rows);
    shell.gap(16);
  }
  if (data.money && data.money.total > 0) {
    const m = data.money;
    const rows = [['Contract', money(m.contract)]];
    if (m.approvedChanges) rows.push(['Approved change orders', signedMoney(m.approvedChanges)]);
    rows.push(['Project total', money(m.total)], ['Paid to date', money(m.paid)], ['Remaining on project', money(m.balance)]);
    rows.head = ['Project summary', 'Amount'];
    twoCols(shell, rows);
  }
  return shell.finish();
}

export async function renderReceiptPdf(data) {
  const p = data.payment;
  const shell = await start(data, 'RECEIPT', `Receipt ${data.receiptNumber}`, data.number, [['Receipt', data.receiptNumber], ['Date', p.dateLabel]]);
  block(shell, 'Received from', clientLines(data));
  if (data.projectAddress) block(shell, 'Project address', [data.projectAddress]);
  const rows = [[p.invoiceLabel, money(p.amount), `Project ${data.number}`]];
  if (p.fee > 0) rows.push(['Card processing fee', money(p.fee)]);
  twoCols(shell, rows);
  drawTotal(shell, p.status === 'succeeded' ? 'Total paid' : 'Total submitted', money(p.charged));
  shell.gap(12);
  shell.paragraph(`Paid by ${p.method.toLowerCase()} on ${p.dateLabel}. Thank you.`, { width: WIDTH });
  return shell.finish();
}

export async function renderChangeOrderPdf(data) {
  const shell = await start(data, 'CHANGE ORDER', `Change order ${data.number}`, data.number, [['Project', data.number || 'Draft'], ['Date', data.dateLabel]]);
  block(shell, 'Prepared for', clientLines(data));
  if (data.projectAddress) block(shell, 'Project address', [data.projectAddress]);
  twoCols(shell, [[data.description || 'Change to the work', signedMoney(data.amount)]]);
  shell.gap(14);
  const rows = [['Project total before this change', money(data.before)], ['This change', signedMoney(data.amount)], [data.approved ? 'Project total with this change' : 'Project total if approved', money(data.after)]];
  rows.head = ['Running total', 'Amount'];
  twoCols(shell, rows);
  shell.gap(16);
  shell.paragraph(CHANGE_ORDER_TERMS, { size: 8.4, color: COLOR.muted });
  shell.gap(16);
  if (data.mandatory) block(shell, 'Required change', ['This change is required to continue the work and could not be declined.']);
  if (data.declined) {
    block(shell, 'Declined', [`Declined on ${data.declinedLabel}.`, data.declineReason]);
  } else {
    // Unsigned copies carry blank lines so they can be signed on paper.
    const boxes = data.signatures.length ? data.signatures : data.approval ? [] : [{ role: 'Contractor' }, { role: 'Customer' }];
    shell.ensure(110);
    shell.label('Signatures');
    shell.y += 14;
    const top = shell.y;
    for (const [i, s] of boxes.entries()) {
      const x = PAGE.left + i * (WIDTH / 2);
      if (s.image) try {
        const image = await shell.pdf.embedPng(s.image);
        const size = image.scaleToFit(200, 52);
        shell.page.drawImage(image, { x, y: 792 - top - 56, width: size.width, height: size.height });
      } catch { /* an unreadable image leaves the line blank */ }
      shell.rule(top + 60, { x, width: WIDTH / 2 - 20, color: COLOR.ink });
      shell.text(s.name ? `${s.role}: ${s.name}` : s.role, x, top + 66, { size: 8.4 });
      shell.text(s.dateLabel || 'Date', x, top + 79, { size: 7.6, color: COLOR.muted });
    }
    shell.y = top + 96;
  }
  if (data.approved && (data.approval || data.approvedByName) && !data.declined) {
    // The record that backs the signature: who, what amount, when, from where.
    const a = data.approval;
    shell.gap(10);
    block(shell, 'Approval record', [
      `Approved by ${a?.name || data.approvedByName} on ${a?.atLabel || data.approvedLabel}.`,
      `Amount approved: ${signedMoney(a?.amount ?? data.amount)}. The customer typed their name, confirmed the approval box and drew their signature.`,
      a?.ip ? `Recorded from IP address ${a.ip}.` : '',
    ].filter(Boolean));
  }
  return shell.finish();
}

export const invoicePdfName = data => `McLoud-Invoice-${slug(`${data.number}-${data.label}`)}.pdf`;
export const receiptPdfName = data => `McLoud-Receipt-${slug(`${data.number}-${data.receiptNumber}`)}.pdf`;
export const changeOrderPdfName = data => `McLoud-Change-Order-${slug(`${data.number}-${data.dateLabel}`)}.pdf`;
