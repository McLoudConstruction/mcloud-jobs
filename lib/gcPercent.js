// General conditions as a percentage of the picked work plus flat items. Pure.
// The database figures the same thing in _refresh_gc (migration 220).
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

// subtotal: the price of the picked base or Choice and Options.
export function percentPrice(config, subtotal) {
  const cents = Math.round(num(subtotal) * 100);
  if (!config || cents <= 0) return 0;
  const layer = Math.max(Math.round(cents * num(config.percent) / 100 + 1e-6), Math.round(num(config.minimum) * 100));
  return (layer + Math.round(num(config.flat_price) * 100)) / 100;
}

// Standard items plus what was saved on this estimate.
export function percentLines(items, saved = []) {
  const mine = new Map((saved || []).map(l => [l.key, l]));
  const standard = [...(items || [])].sort((a, b) => num(a.sort_order) - num(b.sort_order)).map(i => {
    const old = mine.get(i.key);
    mine.delete(i.key);
    return old || { key: i.key, label: i.label, treatment: i.treatment, on: i.default_on !== false, qty: 1, unit_cost: i.treatment === 'flat' ? i.unit_cost ?? null : null };
  });
  return [...standard, ...mine.values()];
}

const flatOn = lines => lines.filter(l => l.on && l.treatment === 'flat');
export const flatCost = lines => flatOn(lines).reduce((s, l) => s + Math.round(num(l.qty ?? 1) * num(l.unit_cost) * 100), 0) / 100;
export const missingCost = lines => flatOn(lines).filter(l => num(l.qty ?? 1) > 0 && !(num(l.unit_cost) > 0));
