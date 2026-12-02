// The black header table used for scope, summaries and schedules.
import { PAGE, WIDTH, COLOR } from './shell.js';

// columns: [{ key, label, x, width, align }]. A cell is a list of pieces:
// { text, font, size, color }.
// `tail` is the room needed under the last row, for a total or a note. A table
// that has to run on shares its rows evenly between the pages, so no page is
// left holding a line or two. `fill` packs each page full instead.
export function drawTable(shell, columns, rows, { header = true, tail = 0, fill = false } = {}) {
  const { fonts } = shell;
  const HEAD = 23.25;
  const drawHead = () => {
    if (!header) return;
    shell.rect(PAGE.left, shell.y, WIDTH, HEAD, COLOR.ink);
    for (const c of columns) {
      shell.text(c.label.toUpperCase(), c.align === 'right' ? c.x + c.width : c.x, shell.y + 8, { font: fonts.mono, size: 7.2, color: COLOR.paper, align: c.align || 'left', tracking: 0.8 });
    }
    shell.y += HEAD;
  };

  const layout = row => columns.map(c => {
    const lines = [];
    for (const piece of [].concat(row.cells[c.key] || [])) {
      if (!piece || !piece.text) continue;
      const font = piece.font || fonts.body;
      const size = (piece.size || 7.9) * shell.density.scale;
      for (const text of shell.wrap(piece.text, font, size, c.width)) lines.push({ text, font, size, color: piece.color || COLOR.ink, height: size * shell.density.leading });
    }
    return lines;
  });
  const { pad } = shell.density;
  const heightOf = cols => Math.max(12, ...cols.map(lines => lines.reduce((s, l) => s + l.height, 0))) + pad;

  const first = rows.length ? heightOf(layout(rows[0])) : 0;
  shell.ensure((header ? HEAD : 0) + Math.min(first, 120));
  drawHead();

  const breaks = fill ? new Set() : evenBreaks(
    rows.map(row => heightOf(layout(row))),
    shell.bottom - shell.y,
    // A following page also repeats the header and, in a section, its label.
    PAGE.bottom - PAGE.top - (header ? HEAD : 0) - (shell.continued ? 17 : 0),
    tail,
  );
  for (const [index, row] of rows.entries()) {
    let cols = layout(row);
    const need = heightOf(cols) + (index === rows.length - 1 ? tail : 0);
    if (breaks.has(index) || (shell.y + need > shell.bottom && need <= PAGE.bottom - PAGE.top - HEAD - 20)) { shell.newPage(); drawHead(); }
    // A row taller than a page carries on to the next one.
    for (;;) {
      const room = shell.bottom - shell.y - pad;
      const now = [];
      const later = [];
      for (const lines of cols) {
        let used = 0;
        let cut = 0;
        while (cut < lines.length && used + lines[cut].height <= room) { used += lines[cut].height; cut += 1; }
        now.push(lines.slice(0, cut));
        later.push(lines.slice(cut));
      }
      const height = heightOf(now);
      if (row.fill) shell.rect(PAGE.left, shell.y, WIDTH, height, row.fill);
      columns.forEach((c, i) => {
        let y = shell.y + pad / 2;
        for (const line of now[i]) {
          shell.text(line.text, c.align === 'right' ? c.x + c.width : c.x, y, { font: line.font, size: line.size, color: line.color, align: c.align || 'left' });
          y += line.height;
        }
      });
      shell.y += height;
      if (later.every(l => !l.length)) break;
      cols = later;
      shell.newPage();
      drawHead();
    }
    shell.rule(shell.y - 0.75);
  }
}

// Which rows should start a new page. It uses as few pages as filling each one
// would, then lowers the fill line until the pages are as level as they can be.
export function evenBreaks(heights, first, next, tail = 0) {
  const pack = limit => {
    const starts = [];
    let used = 0;
    let room = Math.min(first, limit);
    for (let i = 0; i < heights.length; i += 1) {
      const h = heights[i] + (i === heights.length - 1 ? tail : 0);
      if (used + h > room && used > 0) { starts.push(i); used = 0; room = Math.min(next, limit); }
      if (h > room) return null;
      used += h;
    }
    return starts;
  };
  const full = pack(Infinity);
  if (!full || !full.length) return new Set();
  let low = 0;
  let high = Math.max(first, next);
  let best = full;
  for (let step = 0; step < 24; step += 1) {
    const mid = (low + high) / 2;
    const tried = pack(mid);
    if (tried && tried.length === full.length) { best = tried; high = mid; } else low = mid;
  }
  return new Set(best);
}

// The ruled total line at the right of a table.
export function drawTotal(shell, label, value, { strong = true } = {}) {
  shell.ensure(30);
  shell.rule(shell.y + 6, { x: 330, width: PAGE.right - 330, height: strong ? 1.5 : 0.75, color: COLOR.ink });
  shell.text(label.toUpperCase(), 330, shell.y + 14.5, { font: shell.fonts.monoBold, size: 8.2, tracking: 0.6 });
  shell.text(value, PAGE.right - 8, shell.y + 13.5, { font: shell.fonts.monoBold, size: 9.4, align: 'right' });
  shell.y += 30;
}
