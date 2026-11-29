// The black header table used for scope, summaries and schedules.
import { PAGE, WIDTH, COLOR } from './shell.js';

// columns: [{ key, label, x, width, align }]. A cell is a list of pieces:
// { text, font, size, color }.
export function drawTable(shell, columns, rows, { header = true } = {}) {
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
      const size = piece.size || 7.9;
      for (const text of shell.wrap(piece.text, font, size, c.width)) lines.push({ text, font, size, color: piece.color || COLOR.ink, height: size * 1.4 });
    }
    return lines;
  });
  const heightOf = cols => Math.max(12, ...cols.map(lines => lines.reduce((s, l) => s + l.height, 0))) + 13;

  const first = rows.length ? heightOf(layout(rows[0])) : 0;
  shell.ensure((header ? HEAD : 0) + Math.min(first, 120));
  drawHead();

  for (const row of rows) {
    let cols = layout(row);
    const full = heightOf(cols);
    if (shell.y + full > PAGE.bottom && full <= PAGE.bottom - PAGE.top - HEAD) { shell.newPage(); drawHead(); }
    // A row taller than a page carries on to the next one.
    for (;;) {
      const room = PAGE.bottom - shell.y - 13;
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
        let y = shell.y + 6.5;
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

// The ruled total line at the right of a table.
export function drawTotal(shell, label, value, { strong = true } = {}) {
  shell.ensure(30);
  shell.rule(shell.y + 6, { x: 330, width: PAGE.right - 330, height: strong ? 1.5 : 0.75, color: COLOR.ink });
  shell.text(label.toUpperCase(), 330, shell.y + 14.5, { font: shell.fonts.monoBold, size: 8.2, tracking: 0.6 });
  shell.text(value, PAGE.right - 8, shell.y + 13.5, { font: shell.fonts.monoBold, size: 9.4, align: 'right' });
  shell.y += 30;
}
