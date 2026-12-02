// The contract as printed letter pages. The screen shows these same pages, so
// what a customer reads, downloads and prints is one layout. The wording lives
// in lib/contractText.js.
import { createShell, PAGE, WIDTH, COLOR } from './shell.js';
import { drawTable } from './table.js';
import { contractClauses, contractKind, TERMS_INTRO } from '../contractText.js';
import { contractNotice } from '../contractNotice.js';
import { NOTICE_TEXT, NOTICE_TITLE } from '../noticeToOwner.js';
import { fmtMoneyLoose } from '../format.js';
import { partyAddress } from '../partyAddress.js';

const clean = v => String(v ?? '').trim();

function day(value) {
  if (!value) return '';
  const d = new Date(String(value).length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

function banner(shell, tag, name, keepWith = 40) {
  shell.ensure(36 + keepWith);
  shell.label(tag);
  shell.y += 12;
  shell.text(name.toUpperCase(), PAGE.left, shell.y, { font: shell.fonts.display, size: 16.5 });
  shell.y += 23;
  shell.rule(shell.y, { color: COLOR.tan });
  shell.y += 10;
}

function parties(shell, job, party) {
  const top = shell.y;
  const contact = clean(job.customer_contact);
  const second = contact && contact.toLowerCase() !== clean(job.customer_name).toLowerCase() ? contact : '';
  const column = (x, title, rows) => {
    shell.label(title, x, top);
    let y = top + 15;
    rows.filter(Boolean).forEach((value, i) => {
      for (const line of shell.wrap(value, shell.fonts.body, 9.4, 249)) {
        shell.text(line, x, y, { size: 9.4, color: i ? COLOR.muted : COLOR.ink });
        y += 12.5;
      }
      shell.rule(y + 1.5, { x, width: 249 });
      y += 5;
    });
    return y;
  };
  const left = column(PAGE.left, 'Contractor', ['McLoud Construction']);
  const right = column(321, party, [clean(job.customer_name) || 'Owner / client name', second, clean(partyAddress(job))]);
  shell.y = Math.max(left, right) + 16;
}

function project(shell, job, date) {
  const { fonts } = shell;
  banner(shell, 'Project', 'Project details');
  for (const [label, value] of [['Jobsite:', clean(job.project_address) || 'Not entered'], ['Contract date:', date]]) {
    const lead = shell.width(label, fonts.bodyBold, 9) + 4;
    const lines = shell.wrap(value, fonts.body, 9, WIDTH - lead);
    shell.ensure(lines.length * 13.5);
    shell.text(label, PAGE.left, shell.y, { font: fonts.bodyBold });
    for (const line of lines) { shell.text(line, PAGE.left + lead, shell.y); shell.y += 13.5; }
  }
  shell.gap(7);
  shell.paragraph(clean(job.description) || 'No description entered yet.', { color: clean(job.description) ? COLOR.ink : COLOR.muted });
  shell.gap(16);
}

function scope(shell, job) {
  const items = (job.scope_items || []).filter(s => clean(s?.text));
  banner(shell, 'Scope of work', 'What we will do', 60);
  drawTable(shell, [
    { key: 'n', label: '#', x: 49.5, width: 20 },
    { key: 'scope', label: 'Scope of work', x: 76.5, width: PAGE.right - 76.5 - 8 },
  ], (items.length ? items : [{ text: 'No scope items added yet.' }]).map((s, i) => ({
    cells: {
      n: { text: String(i + 1).padStart(2, '0'), font: shell.fonts.mono, size: 8.2, color: COLOR.tan },
      scope: { text: s.text, size: 8.8 },
    },
  })), { fill: true });
  shell.gap(18);
}

const LEAD = 13;

// A titled paragraph. It fills the page and runs on, keeping at least two lines
// on each side of a break, so no page is left half empty.
function clause(shell, title, body) {
  const { fonts } = shell;
  const lines = shell.wrap(body, fonts.body, 8.8, WIDTH);
  // Three lines or fewer cannot be split that way, so they stay whole.
  shell.ensure(15 + (lines.length > 3 ? 2 : lines.length) * LEAD);
  shell.text(title, PAGE.left, shell.y, { font: fonts.bodyBold, size: 9.4 });
  shell.y += 15;
  lines.forEach((line, i) => {
    const room = Math.floor((shell.bottom - shell.y) / LEAD);
    if (room < 1 || (room === 1 && lines.length - i === 2)) shell.newPage();
    shell.text(line, PAGE.left, shell.y, { size: 8.8 });
    shell.y += LEAD;
  });
  shell.gap(11);
}

function terms(shell, job, commercial) {
  banner(shell, 'Terms and conditions', 'The terms', 75);
  shell.paragraph(TERMS_INTRO, { size: 8.2, color: COLOR.muted });
  shell.gap(12);
  const extra = (job.additional_terms || []).filter(t => clean(t?.text));
  if (extra.length) clause(shell, 'Additional terms', extra.map(t => clean(t.text)).join('\n'));
  for (const [title, body] of contractClauses(job, commercial)) clause(shell, title, body);
  shell.gap(7);
}

// The total stays on the same page as its payments where it can.
function price(shell, job) {
  const draw = () => priceBlock(shell, job);
  const height = shell.measure(draw);
  if (height <= 200) shell.ensure(height);
  draw();
}

function priceBlock(shell, job) {
  const { fonts } = shell;
  const stones = job.milestones || [];
  banner(shell, 'Contract price', 'Price and payments', 80);
  shell.rect(PAGE.left, shell.y, WIDTH, 34, COLOR.paper);
  shell.text('TOTAL CONTRACT PRICE', PAGE.left + 12, shell.y + 13, { font: fonts.mono, size: 8.2, tracking: 0.9 });
  shell.text(fmtMoneyLoose(job.contract_price), PAGE.right - 12, shell.y + 9.5, { font: fonts.monoBold, size: 15, align: 'right' });
  shell.y += 44;
  if (stones.length) {
    drawTable(shell, [
      { key: 'desc', label: 'Payment milestone', x: 49.5, width: 360 },
      { key: 'amount', label: 'Amount', x: PAGE.right - 128, width: 120, align: 'right' },
    ], stones.map(m => ({ cells: { desc: { text: m.desc, size: 8.8 }, amount: { text: String(m.amount ?? ''), font: fonts.mono, size: 8.2 } } })));
  }
  shell.gap(18);
}

// RSMo 429.012 asks for ten point bold. The wording is never edited here.
function notice(shell) {
  const { fonts } = shell;
  const size = 10.4;
  const lines = shell.wrap(NOTICE_TEXT, fonts.bodyBold, size, WIDTH - 24);
  const height = 34 + lines.length * 15 + 8;
  shell.ensure(height);
  const top = shell.y;
  for (const [x, y, w, h] of [[PAGE.left, top, WIDTH, 1.5], [PAGE.left, top + height - 1.5, WIDTH, 1.5], [PAGE.left, top, 1.5, height], [PAGE.right - 1.5, top, 1.5, height]]) shell.rect(x, y, w, h, COLOR.ink);
  const title = NOTICE_TITLE.toUpperCase();
  shell.text(title, PAGE.left + (WIDTH - shell.width(title, fonts.bodyBold, size)) / 2, top + 11, { font: fonts.bodyBold, size });
  lines.forEach((line, i) => shell.text(line, PAGE.left + 12, top + 32 + i * 15, { font: fonts.bodyBold, size }));
  shell.y = top + height + 10;
}

function signature(shell, job, party, image) {
  const { fonts } = shell;
  const statutory = contractNotice(job) === 'statutory';
  const signed = job.contract_signatures?.owner;
  const acknowledgment = `By signing below, the ${party} acknowledges receiving the Notice to Owner above before making any payment, and agrees to this contract.`;
  const draw = () => {
    banner(shell, 'Signature', 'Signature', 0);
    if (job.contract_finalized_at) {
      shell.paragraph(`This document was submitted and finalized on ${day(job.contract_finalized_at.slice(0, 10))}. It can no longer be edited.`, { size: 8.4, color: COLOR.green });
      shell.gap(8);
    }
    if (statutory) { notice(shell); shell.paragraph(acknowledgment); shell.gap(8); }
    shell.ensure(96);
    const top = shell.y;
    if (image) {
      const fit = image.embedded.scaleToFit(200, 50);
      shell.image(image.embedded, { x: PAGE.left, y: top + 52 - fit.height, width: fit.width, height: fit.height }, image.src);
    }
    shell.rule(top + 54, { width: 260, color: COLOR.ink });
    const who = [clean(signed?.name), clean(signed?.title)].filter(Boolean).join(', ');
    shell.text(who ? `${party}: ${who}` : party, PAGE.left, top + 60, { size: 8.8 });
    shell.text(signed?.date ? `Date: ${day(signed.date)}` : 'Date', PAGE.left, top + 73, { size: 7.8, color: COLOR.muted });
    if (signed?.signed_at) shell.text(`Signed electronically · ${new Date(signed.signed_at).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`, PAGE.left, top + 84, { size: 7.4, color: COLOR.muted });
    shell.y = top + 96;
  };
  const height = shell.measure(draw);
  shell.ensure(height);
  draw();
}

// withSignature false leaves the signing area off, for the screen where the
// customer signs underneath the pages.
export async function layoutContract({ job, company, withSignature = true, today = new Date() }) {
  const { commercial, title, party } = contractKind(job);
  const number = clean(job.project_number);
  const date = day(today);
  const shell = await createShell({
    title: [company.brandName, title, number].filter(Boolean).join(' '),
    heading: 'CONTRACT',
    number,
    company,
    meta: [['Contract no.', number || 'Draft'], ['Date', date]],
    continuationMeta: [['Contract no.', number || 'Draft'], [party, clean(job.customer_name) || 'Not entered']],
  });
  let image = null;
  const src = job.contract_signatures?.owner?.signature;
  if (withSignature && /^data:image\/png;base64,/.test(src || '')) {
    try { image = { src, embedded: await shell.pdf.embedPng(src) }; } catch { /* an unreadable image leaves the line blank */ }
  }
  shell.text(title.toUpperCase(), PAGE.left, shell.y, { font: shell.fonts.display, size: 21 });
  shell.y += 33;
  parties(shell, job, party);
  project(shell, job, date);
  scope(shell, job);
  terms(shell, job, commercial);
  price(shell, job);
  if (withSignature) signature(shell, job, party, image);
  const bytes = await shell.finish();
  return { bytes, pages: shell.marks };
}

export async function contractPdfBase64(options) {
  const { bytes } = await layoutContract(options);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
