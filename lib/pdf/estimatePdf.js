// The printable estimate. Takes the same document the customer portal reads.
// There is no signature block: approval and signing happen in the portal.
import { createShell, PAGE, WIDTH, COLOR } from './shell.js';
import { drawTable, drawTotal } from './table.js';
import { summarize, compareChoices, generalFor } from '../estimateDocument.js';
import { durationLabel } from '../estimateModel.js';
import { estimatePdfName } from './estimatePdfName.js';

const money = value => {
  const n = Number(value) || 0;
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const TBC = 'To be confirmed';

function scopeTable(shell, lines) {
  const { fonts } = shell;
  const amounts = lines.some(l => l.amount !== null);
  const notes = lines.some(l => l.note);
  const amountWidth = amounts ? 70 : 0;
  const noteWidth = notes ? 134 : 0;
  const noteX = PAGE.right - 8 - amountWidth - noteWidth;
  const scopeWidth = (notes ? noteX : PAGE.right - 8 - amountWidth) - 76.5 - 10;
  const columns = [
    { key: 'n', label: '#', x: 49.5, width: 20 },
    { key: 'scope', label: 'Scope of work', x: 76.5, width: scopeWidth },
    ...(notes ? [{ key: 'note', label: 'Notes', x: noteX, width: noteWidth - 10 }] : []),
    ...(amounts ? [{ key: 'amount', label: 'Amount', x: PAGE.right - 8 - amountWidth, width: amountWidth, align: 'right' }] : []),
  ];
  drawTable(shell, columns, lines.map((line, i) => ({
    cells: {
      n: { text: String(i + 1).padStart(2, '0'), font: fonts.mono, size: 8.2, color: COLOR.tan },
      scope: [
        { text: line.text, font: fonts.bodyBold, size: 8.8 },
        { text: line.detail, color: COLOR.muted },
        { text: line.swatchLabel ? `Selection: ${line.swatchLabel}` : '', color: COLOR.muted },
      ],
      note: { text: line.note, color: COLOR.muted },
      amount: { text: line.amount === null ? '' : money(line.amount), font: fonts.mono, size: 8.2 },
    },
  })));
}

// A titled block of work: a Choice, an Option, the base bid or general conditions.
function section(shell, { tag, name, price, description, lines, total, extra }) {
  const { fonts } = shell;
  shell.ensure(110);
  shell.label(tag);
  if (extra) shell.label(extra, PAGE.right, shell.y, { align: 'right' });
  shell.y += 12;
  const title = shell.wrap(String(name || tag).toUpperCase(), fonts.display, 16.5, price === null ? WIDTH : WIDTH - 130);
  title.forEach((line, i) => shell.text(line, PAGE.left, shell.y + i * 18, { font: fonts.display, size: 16.5 }));
  if (price !== null) shell.text(money(price), PAGE.right, shell.y + 2.5, { font: fonts.monoBold, size: 12, align: 'right' });
  shell.y += title.length * 18 + 5;
  shell.rule(shell.y, { color: COLOR.tan });
  shell.y += 6.75;
  if (description) { shell.gap(2); shell.paragraph(description, { size: 8.4, color: COLOR.muted }); shell.gap(6); }
  if (lines.length) scopeTable(shell, lines);
  if (total) drawTotal(shell, total[0], total[1]);
  shell.gap(18);
}

function heading(shell, title, intro) {
  shell.ensure(70);
  shell.label(title);
  shell.y += 15;
  if (intro) { shell.paragraph(intro); shell.gap(8); }
}

function front(shell, doc) {
  const { fonts } = shell;
  const top = shell.y;
  const column = (x, title, rows) => {
    shell.label(title, x, top);
    let y = top + 15;
    rows.filter(Boolean).forEach((value, i) => {
      const size = i ? 9 : 9.4;
      const lines = shell.wrap(value, fonts.body, size, 249);
      for (const line of lines) { shell.text(line, x, y, { size }); y += 12; }
      shell.rule(y + 1.5, { x, width: 249 });
      y += 4.5;
    });
    return y;
  };
  const left = column(42, 'Prepared for', [doc.client.name || 'Customer', doc.client.contact, ...doc.client.addressLines]);
  const right = column(321, 'Project', [doc.title, doc.projectAddress, doc.preparer?.name ? `Prepared by ${doc.preparer.name}` : '']);
  shell.y = Math.max(left, right) + 14;
  if (doc.summary) { heading(shell, 'Project summary'); shell.paragraph(doc.summary); shell.gap(14); }
  if (doc.recommendation) { heading(shell, 'Our recommendation'); shell.paragraph(doc.recommendation); shell.gap(14); }
}

function choices(shell, doc) {
  const { fonts } = shell;
  const rows = compareChoices(doc);
  const count = doc.choices.length;
  const labelWidth = count > 3 ? 190 : 230;
  const cell = (WIDTH - 8 - labelWidth) / count;
  const columns = [
    { key: 'label', label: 'Included', x: 49.5, width: labelWidth - 16 },
    ...doc.choices.map((c, i) => ({ key: c.id, label: c.tag, x: PAGE.left + labelWidth + i * cell, width: cell - 8, align: 'right' })),
  ];
  heading(shell, 'Choices at a glance', 'Each Choice is priced as a complete scope. Pick one Choice in the customer portal. Line item detail for every Choice follows.');
  const table = rows.map(row => ({
    cells: {
      label: { text: row.label, size: 8.4 },
      ...Object.fromEntries(doc.choices.map((c, i) => {
        const value = row.cells[i];
        const shown = !value ? 'No' : value === row.label ? 'Yes' : value;
        return [c.id, { text: shown, size: 8, color: value ? COLOR.ink : COLOR.muted }];
      })),
    },
  }));
  table.push({
    fill: COLOR.paper,
    cells: {
      label: { text: 'Total', font: fonts.bodyBold, size: 8.8 },
      ...Object.fromEntries(doc.choices.map(c => [c.id, { text: money(summarize(doc, { choiceId: c.id }).total), font: fonts.monoBold, size: 8.4 }])),
    },
  });
  drawTable(shell, columns, table);
  const byChoice = doc.choices.some(c => c.generalConditions);
  if (doc.generalConditions) {
    const note = byChoice
      ? `Totals include each Choice's own general conditions: ${doc.choices.map(c => `${c.tag} ${money(c.generalConditions?.price || 0)}`).join(', ')}.`
      : `Totals include general conditions of ${money(doc.generalConditions.price)}.`;
    shell.gap(7); shell.paragraph(note, { size: 8, color: COLOR.muted });
  }

  for (const choice of doc.choices) {
    shell.newPage();
    section(shell, {
      tag: choice.tag, name: choice.name || choice.tag, price: choice.price, description: choice.description, lines: choice.lines,
      extra: choice.recommended ? 'Recommended' : choice.durationDays ? durationLabel(choice.durationDays) : '',
      total: [`${choice.tag} ${doc.generalConditions ? 'scope' : 'subtotal'}`, money(choice.price)],
    });
    if (choice.generalConditions) generalConditions(shell, { ...doc, generalConditions: generalFor(doc, choice) }, `Added when you pick ${choice.tag}.`);
  }
  if (doc.generalConditions && !doc.choices.some(c => c.generalConditions)) generalConditions(shell, doc, 'Added once to the Choice you pick.');
}

function generalConditions(shell, doc, note) {
  const gc = doc.generalConditions;
  section(shell, { tag: note, name: gc.label, price: gc.price, description: gc.description, lines: gc.lines });
}

function options(shell, doc) {
  const { fonts } = shell;
  const gc = doc.generalConditions;
  const hasBase = doc.basePrice > 0 || doc.baseLines.length > 0;
  const commercial = doc.projectType === 'commercial';
  const baseName = commercial ? 'Base bid' : 'Base scope';
  if (hasBase) {
    section(shell, { tag: baseName, name: doc.title, price: null, description: '', lines: doc.baseLines, total: [baseName, doc.priced ? money(doc.basePrice) : TBC] });
  }
  heading(shell, 'Options at a glance', `Select any combination of Options in the customer portal. Your total is ${hasBase ? `the ${baseName.toLowerCase()}, plus ` : ''}${gc ? 'general conditions (charged once), plus ' : ''}the Options you select.`);
  const rows = [];
  const row = (tag, name, description, amount, extra = {}) => rows.push({
    ...extra,
    cells: {
      name: [{ text: tag.toUpperCase(), font: fonts.mono, size: 6.8, color: COLOR.tan }, { text: name, font: fonts.bodyBold, size: 8.8 }],
      description: { text: description, color: COLOR.muted },
      amount: { text: money(amount), font: fonts.mono, size: 8.4 },
    },
  });
  if (hasBase) row('Included', baseName, 'The core scope of work.', doc.basePrice);
  if (gc) row('Applies once', gc.label, gc.description || 'Charged once.', gc.price);
  doc.options.forEach((o, i) => row(`Option ${i + 1}`, o.label, o.description, o.price));
  const everything = summarize(doc, { optionIds: doc.options.map(o => o.id) });
  row('All Options', 'Total with every Option', '', everything.total, { fill: COLOR.paper });
  drawTable(shell, [
    { key: 'name', label: 'Item', x: 49.5, width: 150 },
    { key: 'description', label: 'Description', x: 210, width: 270 },
    { key: 'amount', label: 'Amount', x: PAGE.right - 78, width: 70, align: 'right' },
  ], rows);
  shell.gap(20);
  if (gc && gc.lines.length) generalConditions(shell, doc, 'Charged once');
  doc.options.forEach((o, i) => {
    if (!o.lines.length) return;
    shell.ensure(220);
    section(shell, { tag: `Option ${i + 1}`, name: o.label, price: o.price, description: o.description, lines: o.lines });
  });
}

function single(shell, doc) {
  const total = summarize(doc, doc.selection).total;
  const gc = doc.generalConditions;
  if (doc.baseLines.length) scopeTable(shell, doc.baseLines);
  if (gc) generalConditions(shell, doc, 'Included in the total');
  drawTotal(shell, 'Total', doc.priced ? money(total) : TBC);
  shell.gap(14);
}

function timeline(shell, doc) {
  if (!doc.timeline.length) return;
  const { fonts } = shell;
  heading(shell, 'Timeline', 'Start date is confirmed after signing.');
  drawTable(shell, [
    { key: 'when', label: 'Stage', x: 49.5, width: 150 },
    { key: 'what', label: 'What happens', x: 210, width: 352 },
  ], doc.timeline.map(t => ({ cells: { when: { text: t.label, font: fonts.bodyBold, size: 8.6 }, what: { text: t.detail, color: COLOR.muted } } })));
  shell.gap(20);
}

function payments(shell, doc) {
  const { fonts } = shell;
  const picks = doc.choices.length > 0 || doc.options.length > 0;
  const total = picks || !doc.priced ? 0 : summarize(doc, doc.selection).total;
  const live = summarize(doc, doc.selection);
  // Percentages when the total depends on what the customer picks.
  const schedule = summarize({ ...doc, choices: [], options: [], generalConditions: null, basePrice: total }, {}).schedule;
  heading(shell, 'Payment schedule');
  drawTable(shell, [
    { key: 'what', label: 'Payment', x: 42, width: 350 },
    { key: 'how', label: 'Amount', x: PAGE.right - 160, width: 160, align: 'right' },
  ], schedule.map(r => ({
    cells: {
      what: { text: r.label, size: 8.8 },
      how: { text: total > 0 ? money(r.amount) : r.percent === 100 ? `The ${picks ? 'selected ' : ''}total` : r.percent === 100 ? `The ${picks ? 'selected ' : ''}total` : `${r.percent}% of the ${picks ? 'selected ' : ''}total`, font: fonts.mono, size: 8.2 },
    },
  })), { header: false });
  const notes = [
    doc.paymentTerms.kind === 'custom' || doc.paymentTerms.notes ? live.termsText : '',
    picks ? 'Amounts follow what you select in the customer portal.' : '',
    doc.validUntilLabel && !doc.signed ? `This estimate is valid until ${doc.validUntilLabel}.` : '',
  ].filter(Boolean).join(' ');
  if (notes) { shell.gap(7); shell.paragraph(notes, { size: 8, color: COLOR.muted }); }
  shell.gap(20);
}

// Two numbered columns that each flow onto further pages, then the warranty.
function terms(shell, doc) {
  const { fonts } = shell;
  const WIDE = 252;
  const prepare = list => list.map((text, i) => {
    const lead = text.match(/^((?:[A-Z][\w'’-]*)(?: [\w'’-]+){0,3}\.)\s+(.+)$/s);
    const lines = [];
    if (lead) {
      const used = shell.width(`${lead[1]} `, fonts.bodyBold, 8.2);
      const firstLine = shell.wrap(lead[2], fonts.body, 8.2, WIDE - 17 - used)[0] || '';
      const rest = lead[2].replace(/\s+/g, ' ').slice(firstLine.length).trim();
      lines.push({ lead: lead[1], offset: used, text: firstLine });
      shell.wrap(rest, fonts.body, 8.2, WIDE - 17).forEach(t => lines.push({ text: t }));
    } else shell.wrap(text, fonts.body, 8.2, WIDE - 17).forEach(t => lines.push({ text: t }));
    return { n: i + 1, lines };
  });
  const columns = [
    { title: 'Assumptions', x: 42, queue: prepare(doc.assumptions) },
    { title: 'Exclusions', x: 318, queue: prepare(doc.exclusions) },
  ].filter(c => c.queue.length);
  if (columns.length === 1) columns[0].x = 42;

  let ends = [];
  if (columns.length) {
    // Keep the two lists together on one page when they can be.
    const tallest = Math.max(...columns.map(c => c.queue.reduce((s, item) => s + item.lines.length * 11.6 + 4, 15)));
    shell.ensure(tallest <= PAGE.bottom - PAGE.top ? tallest : 90);
    for (;;) {
      const start = shell.y;
      ends = columns.map(column => {
        if (!column.queue.length) return start;
        shell.label(column.title, column.x, start);
        let y = start + 15;
        while (column.queue.length) {
          const item = column.queue[0];
          const height = item.lines.length * 11.6 + 4;
          if (y + height > PAGE.bottom && y > start + 15) break;
          column.queue.shift();
          shell.text(`${item.n}.`, column.x + 2, y + 0.4, { font: fonts.mono, size: 7.6, color: COLOR.tan });
          for (const line of item.lines) {
            if (line.lead) shell.text(line.lead, column.x + 16.5, y, { font: fonts.bodyBold, size: 8.2 });
            shell.text(line.text, column.x + 16.5 + (line.offset || 0), y, { size: 8.2 });
            y += 11.6;
          }
          y += 4;
        }
        return y;
      });
      if (columns.every(c => !c.queue.length)) break;
      shell.newPage();
    }
    shell.y = Math.max(...ends);
  }

  if (doc.company.warranty && !doc.signed) {
    const x = columns.length === 2 ? 318 : 42;
    const width = columns.length === 2 ? WIDE : WIDTH;
    const lines = shell.wrap(doc.company.warranty, fonts.body, 8.2, width);
    const height = 30 + lines.length * 11.6;
    const under = columns.length === 2 ? ends[1] : shell.y;
    let useX = x;
    let useWidth = width;
    if (under + height <= PAGE.bottom) shell.y = under + 10;
    else { shell.y = Math.max(...ends, shell.y) + 10; useX = 42; useWidth = WIDTH; shell.ensure(height); }
    shell.label('Warranty', useX, shell.y);
    shell.y += 15;
    shell.paragraph(doc.company.warranty, { x: useX, width: useWidth, size: 8.2, leading: 11.6 });
  }
}

export async function renderEstimatePdf(doc) {
  const shell = await createShell({
    title: [doc.company.brandName, 'Estimate', doc.number].filter(Boolean).join(' '),
    heading: 'ESTIMATE',
    number: doc.number,
    company: doc.company,
    meta: [['Estimate no.', doc.number || 'Draft'], ['Date', doc.dateLabel]],
    continuationMeta: [['Estimate no.', doc.number || 'Draft'], ['Project', doc.title]],
  });
  front(shell, doc);
  if (doc.choices.length) choices(shell, doc);
  else if (doc.options.length) options(shell, doc);
  else single(shell, doc);
  timeline(shell, doc);
  payments(shell, doc);
  terms(shell, doc);
  return shell.finish();
}

export { estimatePdfName };
