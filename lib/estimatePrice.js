// The price of one estimate target (the job, a Choice or an Option) from its
// cost lines. Both estimate screens use this so they always agree.
//
// sell = cost / (1 - margin). Sales tax is added to material cost first.
// Margin order: set on the line, then the estimate, then the price book item,
// then the company default. With no per line margins and no defaults this is
// exactly the older single margin calculation.
import { lineTotal } from './estimateTotals.js';

const blank = v => v === null || v === undefined || v === '';
const cents = v => Math.round((v + Number.EPSILON) * 100) / 100;

function pct(value) {
  if (blank(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n < 100 ? n : null;
}

export function lineMargin(item, { marginPercent, companyMarginPercent } = {}) {
  return [item.margin_percent, marginPercent, item.book_margin_percent, companyMarginPercent]
    .map(pct).find(v => v !== null) ?? 0;
}

export function taxRate({ taxPercent, companyTaxPercent } = {}) {
  const found = [taxPercent, companyTaxPercent].find(v => !blank(v));
  const n = Number(found);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

// options: marginPercent and taxPercent typed on this estimate, and the company
// defaults (leave those out for the older behavior).
export function targetPrice(items = [], options = {}) {
  const rate = taxRate(options);
  let materials = 0;
  let labor = 0;
  let sellExact = 0;
  const lines = {};
  const byMargin = new Map();
  for (const item of items) {
    const base = lineTotal(item);
    const isMaterial = item.category !== 'labor';
    if (isMaterial) materials += base; else labor += base;
    const cost = isMaterial ? base * (1 + rate / 100) : base;
    const margin = lineMargin(item, options);
    byMargin.set(margin, (byMargin.get(margin) || 0) + cost);
    if (item.id) lines[item.id] = { base, cost, margin, sell: cents(cost / (1 - margin / 100)) };
  }
  for (const [margin, cost] of byMargin) sellExact += cost / (1 - margin / 100);
  const salesTax = materials * (rate / 100);
  const cost = materials + salesTax + labor;
  const sale = cents(sellExact);
  return {
    materials, labor, salesTax, cost, sale, lines,
    taxPercent: rate,
    profit: sale - cost,
    marginPercent: sale > 0 ? ((sale - cost) / sale) * 100 : null,
    mixed: byMargin.size > 1,
  };
}

// A saved price keeps following the calculation only if it matched it when the
// screen opened (or there was none). A price someone set by hand is left alone
// until they choose the calculated one.
export function priceFollows({ saved, calculated, minimum = 0 }) {
  const have = Number(saved) || 0;
  if (!have) return true;
  if (Math.abs(have - calculated) < 0.01) return true;
  return minimum > 0 && Math.abs(have - minimum) < 0.005 && calculated < minimum;
}

// What to save. A price held at the contract minimum stays there.
export function priceToSave({ saved, calculated, minimum = 0 }) {
  const held = minimum > 0 && Math.abs((Number(saved) || 0) - minimum) < 0.005;
  return held ? Math.max(calculated, minimum) : calculated;
}
