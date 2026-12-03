// The subcontractor agreement as printed pages, in the same frame as the
// customer contract, with a signature block for each party.
import { createShell, PAGE, WIDTH, COLOR } from './shell.js';
import { parseAgreement } from '../subAgreement.js';

const clean = v => String(v ?? '').trim();
const LEAD = 13;

function day(value) {
  const d = value ? new Date(value) : null;
  return !d || Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

function banner(shell, tag, name, keep = 40) {
  shell.ensure(36 + keep);
  shell.label(tag);
  shell.y += 12;
  shell.text(name.toUpperCase(), PAGE.left, shell.y, { font: shell.fonts.display, size: 16.5 });
  shell.y += 23;
  shell.rule(shell.y, { color: COLOR.tan });
  shell.y += 10;
}

function column(shell, x, top, title, rows) {
  shell.label(title, x, top);
  let y = top + 15;
  rows.map(clean).filter(Boolean).forEach((value, i) => {
    for (const line of shell.wrap(value, shell.fonts.body, 9.4, 249)) {
      shell.text(line, x, y, { size: 9.4, color: i ? COLOR.muted : COLOR.ink });
      y += 12.5;
    }
    shell.rule(y + 1.5, { x, width: 249 });
    y += 5;
  });
  return y;
}

async function picture(shell, src) {
  if (!/^data:image\/png;base64,/.test(src || '')) return null;
  try { return { src, embedded: await shell.pdf.embedPng(src) }; } catch { return null; }
}

function signBlock(shell, who, image, name, title, signedAt, by) {
  const top = shell.y;
  shell.text(who, PAGE.left, top, { font: shell.fonts.bodyBold, size: 9.4 });
  if (image) {
    const fit = image.embedded.scaleToFit(200, 40);
    shell.image(image.embedded, { x: PAGE.left, y: top + 56 - fit.height, width: fit.width, height: fit.height }, image.src);
  }
  shell.rule(top + 58, { width: 260, color: COLOR.ink });
  shell.rule(top + 58, { x: 330, width: 130, color: COLOR.ink });
  const named = [clean(name), clean(title)].filter(Boolean).join(', ');
  shell.text(named || 'Signature, printed name and title', PAGE.left, top + 63, { size: 8.4, color: named ? COLOR.ink : COLOR.muted });
  if (signedAt) shell.text(day(signedAt), 330, top + 45, { size: 9 });
  shell.text('Date', 330, top + 63, { size: 7.8, color: COLOR.muted });
  if (signedAt) shell.text(`Signed electronically${by ? ` by ${by}` : ''}`, PAGE.left, top + 76, { size: 7.4, color: COLOR.muted });
  shell.y = top + 104;
}

// signature is a row of sub_agreement_signatures, or null for a blank copy.
export async function layoutSubAgreement({ text, company, sub = {}, signature = null }) {
  const { preface, clauses } = parseAgreement(signature?.agreement_text || text);
  const status = signature ? `Signed ${day(signature.signed_at)}` : 'Not signed';
  const shell = await createShell({
    title: [company.brandName, 'Subcontractor Agreement', clean(sub.name)].filter(Boolean).join(' '),
    heading: 'AGREEMENT',
    number: '',
    company,
    meta: [['Status', status], ['Version', String(signature?.version || 1)]],
    continuationMeta: [['Status', status], ['Subcontractor', clean(sub.name) || 'Not entered']],
  });
  shell.text('SUBCONTRACTOR AGREEMENT', PAGE.left, shell.y, { font: shell.fonts.display, size: 21 });
  shell.y += 33;
  const top = shell.y;
  const left = column(shell, PAGE.left, top, 'Contractor', [company.legalName, `Doing business as ${company.brandName}`, company.phone, company.email]);
  const right = column(shell, 321, top, 'Subcontractor', [sub.name || 'Business name', sub.contact, sub.address, [sub.email, sub.phone].map(clean).filter(Boolean).join(' · ')]);
  shell.y = Math.max(left, right) + 16;
  for (const paragraph of preface) { shell.paragraph(paragraph); shell.gap(6); }
  shell.gap(10);
  banner(shell, 'Terms and conditions', 'The terms', 75);
  for (const [title, body] of clauses) {
    const lines = shell.wrap(body, shell.fonts.body, 8.8, WIDTH);
    shell.ensure(15 + (lines.length > 3 ? 2 : lines.length) * LEAD);
    shell.text(title, PAGE.left, shell.y, { font: shell.fonts.bodyBold, size: 9.4 });
    shell.y += 15;
    lines.forEach((line, i) => {
      const room = Math.floor((shell.bottom - shell.y) / LEAD);
      if (room < 1 || (room === 1 && lines.length - i === 2)) shell.newPage();
      shell.text(line, PAGE.left, shell.y, { size: 8.8 });
      shell.y += LEAD;
    });
    shell.gap(11);
  }
  const ours = await picture(shell, signature?.countersign_image);
  const theirs = await picture(shell, signature?.signature_image);
  shell.ensure(36 + 28 + 208);
  banner(shell, 'Signature', 'Signatures', 0);
  shell.paragraph('By signing below, each party agrees to this agreement, and the person signing confirms authority to bind the business.');
  shell.gap(10);
  signBlock(shell, `Contractor: ${company.legalName} (DBA ${company.brandName})`, ours, signature?.countersign_name, signature?.countersign_title, signature?.countersigned_at, '');
  signBlock(shell, `Subcontractor${clean(sub.name) ? `: ${clean(sub.name)}` : ''}`, theirs, signature?.signer_name, signature?.signer_title, signature?.signed_at, signature?.signed_by_email);
  const bytes = await shell.finish();
  return { bytes, pages: shell.marks };
}
