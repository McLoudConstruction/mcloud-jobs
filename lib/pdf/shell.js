// The printed page every client document shares: letterhead, footer, text
// wrapping and page breaks. Measurements are in points on a US Letter page,
// counted from the top, and follow the approved sample estimates.
import { PDFDocument, PDFString, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import * as assets from './assets.js';
import { BRAND, BLOCK_M_PATH } from '../brand/tokens.js';
import { legalLine, letterheadContact } from '../companyProfile.js';

export const PAGE = { width: 612, height: 792, left: 42, right: 570, top: 138, bottom: 698 };
export const WIDTH = PAGE.right - PAGE.left;
// Table spacing, from the approved look to the tightest that still reads well.
export const DENSITY = [
  { pad: 13, leading: 1.4, scale: 1 },
  { pad: 10, leading: 1.38, scale: 1 },
  { pad: 8, leading: 1.32, scale: 0.97 },
  { pad: 7, leading: 1.28, scale: 0.94 },
];

const hex = value => rgb(...[1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16) / 255));
export const COLOR = Object.fromEntries(Object.entries(BRAND).map(([k, v]) => [k, hex(v)]));

const bytes = base64 => {
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
};

export async function createShell({ title, heading, number, company, meta = [], continuationMeta = [] }) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(title);
  pdf.setAuthor(company.brandName);
  pdf.setCreator(company.brandName);

  const fonts = {};
  for (const name of ['display', 'body', 'bodyBold', 'mono', 'monoBold']) {
    fonts[name] = await pdf.embedFont(bytes(assets[name]), { subset: false, features: { liga: false, clig: false, dlig: false, calt: false } });
  }
  const supported = new Map(Object.values(fonts).map(f => [f, new Set(f.getCharacterSet())]));
  const wordmark = await pdf.embedPng(bytes(assets.wordmark));

  // Characters a font cannot draw are swapped for plain ones, so a pasted
  // symbol never breaks a download.
  const SWAPS = { '‑': '-', '−': '-', '′': "'", '″': '"', ' ': ' ', '→': '->', '≤': '<=', '≥': '>=', '\t': ' ' };
  function clean(value, font) {
    const set = supported.get(font);
    let out = '';
    for (const ch of String(value ?? '').normalize('NFC')) {
      if (ch === '\n') { out += ch; continue; }
      if (set.has(ch.codePointAt(0))) { out += ch; continue; }
      const swap = SWAPS[ch] ?? ch.normalize('NFKD').replace(/[̀-ͯ]/g, '');
      out += [...swap].filter(c => set.has(c.codePointAt(0))).join('');
    }
    return out;
  }

  const fontName = font => Object.keys(fonts).find(k => fonts[k] === font);
  const cssColor = c => `rgb(${[c.red, c.green, c.blue].map(v => Math.round(v * 255)).join(',')})`;
  // What was drawn on each page, so a screen can show the very same pages.
  const mark = op => {
    const index = pdf.getPages().indexOf(shell.page);
    (shell.marks[index] = shell.marks[index] || []).push(op);
  };

  const shell = {
    pdf, fonts, y: PAGE.top, page: null, marks: [],
    bottom: PAGE.bottom,
    dry: false,
    // How tightly tables are set. Raised only to keep a section on one page.
    density: DENSITY[0],
    // Printed above a section that has to run onto another page.
    continued: '',

    // The height something would take, without drawing it.
    measure(draw) {
      const saved = { y: shell.y, bottom: shell.bottom, dry: shell.dry };
      Object.assign(shell, { y: PAGE.top, bottom: Infinity, dry: true });
      draw();
      const height = shell.y - PAGE.top;
      Object.assign(shell, saved);
      return height;
    },

    // True while nothing has been placed on this page yet.
    atTop() { return shell.y <= PAGE.top + 0.5; },

    width(value, font, size) { return font.widthOfTextAtSize(clean(value, font), size); },

    wrap(value, font, size, maxWidth) {
      const lines = [];
      for (const paragraph of clean(value, font).split('\n')) {
        let line = '';
        for (let word of paragraph.split(' ').filter(Boolean)) {
          const next = line ? `${line} ${word}` : word;
          if (font.widthOfTextAtSize(next, size) <= maxWidth) { line = next; continue; }
          if (line) lines.push(line);
          while (font.widthOfTextAtSize(word, size) > maxWidth && word.length > 1) {
            let cut = word.length - 1;
            while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > maxWidth) cut -= 1;
            lines.push(word.slice(0, cut));
            word = word.slice(cut);
          }
          line = word;
        }
        if (line) lines.push(line);
      }
      return lines;
    },

    // y is the top of the text, matching how the layout was measured.
    text(value, x, y, { font = fonts.body, size = 9, color = COLOR.ink, align = 'left', tracking = 0 } = {}) {
      const str = clean(value, font).replace(/\n/g, ' ');
      if (!str) return 0;
      const width = font.widthOfTextAtSize(str, size) + tracking * Math.max(0, str.length - 1);
      if (shell.dry) return width;
      let cursor = align === 'right' ? x - width : x;
      const baseline = PAGE.height - y - size * 0.92;
      mark({ type: 'text', text: str, x: cursor, y: y + size * 0.92, size, width, tracking, font: fontName(font), color: cssColor(color) });
      if (!tracking) shell.page.drawText(str, { x: cursor, y: baseline, size, font, color });
      else for (const ch of str) {
        shell.page.drawText(ch, { x: cursor, y: baseline, size, font, color });
        cursor += font.widthOfTextAtSize(ch, size) + tracking;
      }
      return width;
    },

    // Wrapped text from the current position, flowing onto new pages.
    paragraph(value, { x = PAGE.left, width = WIDTH, font = fonts.body, size = 9, leading = size * 1.52, color = COLOR.ink } = {}) {
      for (const line of shell.wrap(value, font, size, width)) {
        shell.ensure(leading);
        shell.text(line, x, shell.y, { font, size, color });
        shell.y += leading;
      }
    },

    rect(x, y, width, height, color) {
      if (shell.dry) return;
      mark({ type: 'rect', x, y, width, height, color: cssColor(color) });
      shell.page.drawRectangle({ x, y: PAGE.height - y - height, width, height, color });
    },

    rule(y, { x = PAGE.left, width = WIDTH, height = 0.75, color = COLOR.rule } = {}) { shell.rect(x, y, width, height, color); },

    // src is where a screen finds the same picture.
    image(embedded, { x, y, width, height }, src) {
      if (shell.dry) return;
      mark({ type: 'image', src, x, y, width, height });
      shell.page.drawImage(embedded, { x, y: PAGE.height - y - height, width, height });
    },

    // Makes an area of the page open a web address.
    link({ x, y, width, height }, url) {
      if (shell.dry || !url) return;
      const annotation = pdf.context.obj({
        Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0],
        Rect: [x, PAGE.height - y - height, x + width, PAGE.height - y],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
      });
      shell.page.node.addAnnot(pdf.context.register(annotation));
    },

    label(value, x = PAGE.left, y = shell.y, options = {}) {
      return shell.text(String(value).toUpperCase(), x, y, { font: fonts.mono, size: 7.5, color: COLOR.tan, tracking: 1.1, ...options });
    },

    goldDivider(y) {
      shell.rule(y, { height: 1.5, color: COLOR.tan });
      shell.rect(PAGE.left, y - 2.25, 1.5, 6, COLOR.tan);
      shell.rect(PAGE.right - 1.5, y - 2.25, 1.5, 6, COLOR.tan);
    },

    newPage() {
      if (shell.dry) return shell.page;
      shell.page = pdf.addPage([PAGE.width, PAGE.height]);
      const first = pdf.getPageCount() === 1;
      shell.image(wordmark, { x: PAGE.left, y: 36, width: 142.5, height: 51 }, '/brand/mcloud-wordmark.png');
      shell.text(heading, PAGE.right, 33, { font: fonts.display, size: 37, align: 'right' });
      (first ? meta : continuationMeta).slice(0, 2).forEach(([label, value], i) => {
        const y = 84 + i * 15;
        const shown = shell.wrap(String(value).toUpperCase(), fonts.mono, 8.2, 220)[0] || '';
        const used = shell.text(shown, PAGE.right, y, { font: fonts.mono, size: 8.2, align: 'right' });
        shell.label(label, PAGE.right - used - 11, y + 0.3, { align: 'right' });
      });
      shell.goldDivider(118.5);
      shell.y = PAGE.top;
      if (shell.continued) { shell.label(`${shell.continued}, continued`); shell.y += 17; }
      return shell.page;
    },

    // Start a new page unless this much room is left.
    ensure(height) {
      if (shell.y + height <= shell.bottom) return false;
      shell.newPage();
      return true;
    },

    gap(height) { shell.y = Math.min(shell.y + height, shell.bottom); },

    async finish() {
      const pages = pdf.getPages();
      const contact = letterheadContact(company);
      pages.forEach((page, i) => {
        shell.page = page;
        shell.rule(712.5, { height: 1.5, color: COLOR.tan });
        mark({ type: 'path', d: BLOCK_M_PATH, x: PAGE.left, y: 738, color: cssColor(COLOR.ink) });
        page.drawSvgPath(BLOCK_M_PATH, { x: PAGE.left, y: PAGE.height - 738, color: COLOR.ink, borderWidth: 0 });
        shell.text(legalLine(company).toUpperCase(), 84, 745, { font: fonts.mono, size: 6.2, color: COLOR.muted });
        shell.text([number, `Page ${i + 1} of ${pages.length}`].filter(Boolean).join(' · ').toUpperCase(), 84, 756, { font: fonts.mono, size: 6.2, color: COLOR.muted });
        contact.forEach((line, n) => shell.text(line, PAGE.right, 728 + n * 13 + (3 - contact.length) * 13, { font: fonts.mono, size: 7.2, align: 'right' }));
      });
      return pdf.save();
    },
  };

  shell.newPage();
  return shell;
}
