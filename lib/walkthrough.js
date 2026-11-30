// Walkthrough capture: rooms, sizes and the priced items tapped in each. Pure.
import { lineFromBook } from './estimateBuilder.js';

export const ROOM_NAMES = ['Bathroom', 'Kitchen', 'Basement', 'Bedroom', 'Living room', 'Hall', 'Laundry', 'Exterior'];

export const newDraft = () => ({ rooms: [], applied: {}, updatedAt: 0 });

export const newRoom = (id, name, existing = []) => {
  const same = existing.filter(r => r.name === name || r.name.startsWith(`${name} `)).length;
  return { id, name: same ? `${name} ${same + 1}` : name, length: '', width: '', height: '8', note: '', picks: {} };
};

const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const two = n => Math.round(n * 100 + 1e-7) / 100;

export function roomMeasures({ length, width, height } = {}) {
  const l = num(length); const w = num(width); const h = num(height);
  return { floor: two(l * w), walls: two(2 * (l + w) * h), perimeter: two(2 * (l + w)) };
}

export function unitKind(unit) {
  const u = String(unit || '').toLowerCase().replace(/[.\s]/g, '');
  if (/^(sf|sqft|squarefoot|squarefeet|sqfeet)$/.test(u)) return 'area';
  if (/^(lf|linft|linearft|linearfoot|linearfeet|lft)$/.test(u)) return 'length';
  return 'count';
}

// The quantity to start with when an item is tapped, and where it came from.
export function suggestQty(item, room) {
  const m = roomMeasures(room);
  const kind = unitKind(item.unit);
  if (kind === 'area') {
    const onWalls = /wall|backsplash|paint|drywall|surround/i.test(`${item.name} ${item.trade || ''}`);
    const value = onWalls ? m.walls : m.floor;
    return value ? { qty: value, from: onWalls ? 'wall area' : 'floor area' } : { qty: 1, from: '' };
  }
  if (kind === 'length') return m.perimeter ? { qty: m.perimeter, from: 'around the room' } : { qty: 1, from: '' };
  return { qty: 1, from: '' };
}

// Everything picked, added up by item across rooms.
export function totals(draft) {
  const out = {};
  for (const room of draft.rooms) {
    for (const [id, qty] of Object.entries(room.picks)) out[id] = two((out[id] || 0) + (num(qty) || 0));
  }
  return out;
}

// Cost lines still to add: what is picked now beyond what was already added.
export function pendingLines(draft, book) {
  const byId = new Map(book.map(i => [i.id, i]));
  const lines = []; const applied = { ...(draft.applied || {}) }; const missing = [];
  for (const [id, qty] of Object.entries(totals(draft))) {
    const extra = two(qty - (applied[id] || 0));
    if (extra <= 0) continue;
    const item = byId.get(id);
    if (!item) { missing.push(id); continue; }
    lines.push(lineFromBook(item, extra));
    applied[id] = qty;
  }
  return { lines, applied, missing };
}

// Room notes become scope lines, once each.
export function scopeAdditions(draft, existing = []) {
  const have = new Set(existing.map(l => String(l.text || '').trim().toLowerCase()));
  const out = [];
  for (const room of draft.rooms) {
    for (const note of String(room.note || '').split(/\n+/)) {
      const text = note.trim() && `${room.name}: ${note.trim()}`;
      if (text && !have.has(text.toLowerCase())) { have.add(text.toLowerCase()); out.push({ text }); }
    }
  }
  return out;
}

export const pickedCost = (draft, book) => {
  const byId = new Map(book.map(i => [i.id, i]));
  return Object.entries(totals(draft)).reduce((sum, [id, qty]) => sum + (Number(byId.get(id)?.unit_cost) || 0) * qty, 0);
};
