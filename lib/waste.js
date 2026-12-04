// Waste on a material line. The line's quantity is what gets bought (so costs,
// budgets and copies need no changes); the measured amount and the waste percent
// are kept beside it in qty_source.waste.

const num = v => Number(String(v ?? '').replace(/[,\s]/g, '')) || 0;

export function purchaseQty(net, percent, roundUp = true) {
  // Trim floating point noise first, so 100 + 10% buys 110 and not 111.
  const raw = Math.round(num(net) * (1 + Math.max(0, num(percent)) / 100) * 1e6) / 1e6;
  return roundUp ? Math.ceil(raw) : Math.round(raw * 100) / 100;
}

export const wasteOf = item => item?.qty_source?.waste || null;

// What the quantity box shows: the measured amount.
export const measuredQty = item => (wasteOf(item) ? wasteOf(item).net : item?.quantity);

const withoutWaste = source => {
  const { waste, ...rest } = source || {};
  return Object.keys(rest).length ? rest : null;
};

// A new measured amount typed on the line. A calculator's source no longer applies.
export function quantityPatch(item, value) {
  const waste = wasteOf(item);
  if (!waste) return { quantity: value, qty_source: null };
  return { quantity: purchaseQty(value, waste.percent, waste.roundUp), qty_source: { waste: { ...waste, net: value } } };
}

// Setting, changing or clearing the waste percent (or the rounding).
export function wastePatch(item, { percent, roundUp }) {
  const net = measuredQty(item) ?? '';
  const had = wasteOf(item);
  const pct = percent ?? had?.percent ?? '';
  const up = roundUp ?? had?.roundUp ?? true;
  if (!(num(pct) > 0)) return { quantity: net, qty_source: withoutWaste(item.qty_source) };
  return { quantity: purchaseQty(net, pct, up), qty_source: { ...(item.qty_source || {}), waste: { net, percent: pct, roundUp: up } } };
}

// A line that stops being a material goes back to its measured amount.
export const dropWaste = item => (wasteOf(item) ? { quantity: measuredQty(item), qty_source: withoutWaste(item.qty_source) } : {});
