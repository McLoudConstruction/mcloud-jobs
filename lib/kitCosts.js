// The cost lines a job kit carries, turned into estimate lines. Pure functions.
import { lineFromBook } from './estimateBuilder.js';
import { targetPrice } from './estimatePrice.js';
import { appendLines } from './scopeItems.js';

export const BASES = [
  { key: 'fixed', label: 'This quantity' },
  { key: 'floor_sf', label: 'Per sq ft of room floor' },
  { key: 'shower_floor_sf', label: 'Per sq ft of shower floor' },
  { key: 'wall_sf', label: 'Per sq ft of shower wall' },
];

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const one = v => Math.round(v * 10) / 10;

// Room and shower sizes as typed. Walls are the back and two sides.
export function sizesFrom({ roomLengthFt, roomWidthFt, showerWidthIn, showerDepthIn, wallHeightFt } = {}) {
  return {
    floor_sf: one(num(roomLengthFt) * num(roomWidthFt)),
    shower_floor_sf: one((num(showerWidthIn) * num(showerDepthIn)) / 144),
    wall_sf: one(((num(showerWidthIn) + 2 * num(showerDepthIn)) / 12) * num(wallHeightFt)),
  };
}

export const neededSizes = kitLines => [...new Set((kitLines || []).map(l => l.qty_basis).filter(b => b && b !== 'fixed'))];
export const missingSizes = (kitLines, sizes) => neededSizes(kitLines).filter(b => !(sizes?.[b] > 0));

export function kitQuantity(line, sizes) {
  if (!line.qty_basis || line.qty_basis === 'fixed') return num(line.quantity);
  return one(num(sizes?.[line.qty_basis]) * (num(line.quantity) || 1));
}

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

function belongs(kitLine, target) {
  if (target.kind === 'base') return kitLine.part_kind === 'base';
  if (target.kind === 'choice') return kitLine.part_kind === 'all_choices' || (kitLine.part_kind === 'choice' && same(kitLine.part_label, target.label));
  return kitLine.part_kind === 'option' && same(kitLine.part_label, target.label);
}

// targets: [{ kind: 'base' | 'choice' | 'option', id, label }]
export function planKitCosts({ kitLines, book, sizes, targets }) {
  const items = new Map((book || []).map(b => [b.id, b]));
  const ordered = [...(kitLines || [])].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  return targets.map(target => {
    const lines = ordered.filter(l => belongs(l, target)).flatMap(l => {
      const item = items.get(l.price_book_item_id);
      if (!item || item.active === false) return [];
      const line = lineFromBook(item, kitQuantity(l, sizes));
      return [{ ...line, ...(l.qty_basis && l.qty_basis !== 'fixed' ? { qty_source: { kind: 'kit', basis: l.qty_basis } } : {}) }];
    });
    return { target, lines };
  }).filter(p => p.lines.length);
}

// The price for a part just filled from a kit. Held back while a cost is missing.
export function kitPrice(lines, defaults) {
  const calc = targetPrice(lines, defaults);
  const waiting = lines.filter(l => l.needs_price).length;
  return { cost: Math.round(calc.cost * 100) / 100, price: !waiting && calc.sale > 0 ? calc.sale : null, waiting };
}

// Scope wording that price book items bring with them. Wording already on the
// estimate is not repeated.
export function wordingFromBook(scopeItems, lines, book) {
  const items = new Map((book || []).map(b => [b.id, b]));
  const have = new Set((scopeItems || []).map(l => String(l?.text || '').trim().toLowerCase()));
  const additions = [];
  for (const line of lines) {
    const item = items.get(line.price_book_item_id);
    const text = String(item?.scope_text || '').trim();
    if (!text || have.has(text.toLowerCase())) continue;
    have.add(text.toLowerCase());
    additions.push({
      text, detail: item.scope_detail || undefined, change_type: item.change_type || undefined,
      swatch_label: item.swatch_label || undefined, compare_key: item.compare_key || undefined,
    });
  }
  return additions.length ? appendLines(scopeItems || [], additions) : null;
}
