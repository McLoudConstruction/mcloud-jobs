// General conditions from a checklist. Pure functions. Rates are the staff's
// own: a line without one holds the price back instead of guessing.
const num = v => (v === '' || v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const round = v => Math.round((v + Number.EPSILON) * 100) / 100;

export function ruleQty(rule, days) {
  const each = num(rule.quantity) ?? 1;
  if (rule.basis === 'per_job') return each;
  const d = num(days) || 0;
  if (d <= 0) return 0;
  if (rule.basis === 'per_day') return round(d * each);
  if (rule.basis === 'per_week') return Math.ceil(d / 5) * each;
  return Math.ceil(d / (num(rule.every_days) || 5)) * each;
}

const cityMatches = (rule, city) => !String(rule.city || '').trim()
  || String(rule.city).trim().toLowerCase() === String(city || '').trim().toLowerCase();

// Rules plus what was saved. A quantity or cost typed on this estimate is kept;
// everything else follows the work days and the current rules.
export function checklist({ rules, days, city, saved = [] }) {
  const mine = new Map(saved.map(l => [l.key, l]));
  const active = (rules || []).filter(r => r.active !== false && cityMatches(r, city))
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const lines = active.map(r => {
    const old = mine.get(r.key);
    mine.delete(r.key);
    return {
      key: r.key, label: r.label, phrase: r.customer_phrase || r.label.toLowerCase(), unit: r.unit || '',
      on: old ? !!old.on : r.default_on !== false,
      qty: old?.qtyTyped ? old.qty : ruleQty(r, days),
      unit_cost: old?.costTyped ? old.unit_cost : num(r.rate),
      qtyTyped: !!old?.qtyTyped, costTyped: !!old?.costTyped, noCharge: !!old?.noCharge,
      // Counted from the work days, which are not entered yet.
      needsDays: r.basis !== 'per_job' && !(num(days) > 0) && !old?.qtyTyped,
    };
  });
  // Lines added by hand, and lines whose rule has since been removed.
  return [...lines, ...mine.values()];
}

export const needsCost = line => !!line.on && (num(line.qty) || 0) > 0 && !(num(line.unit_cost) > 0) && !line.noCharge;

// sell = cost / (1 - margin). No sales tax on general conditions lines.
export function totals(lines, marginPercent) {
  const margin = num(marginPercent);
  const m = margin !== null && margin >= 0 && margin < 100 ? margin : 0;
  const on = lines.filter(l => l.on && (num(l.qty) || 0) > 0);
  const cost = round(on.reduce((s, l) => s + (num(l.qty) || 0) * (num(l.unit_cost) || 0), 0));
  const missing = on.filter(needsCost);
  const sale = round(cost / (1 - m / 100));
  const needsDays = lines.some(l => l.on && l.needsDays);
  return { cost, price: !missing.length && !needsDays && sale > 0 ? sale : null, sale, missing, needsDays };
}

export const lineSell = (line, marginPercent) => totals([line], marginPercent).sale;

// The sentence and the list the customer reads, from the lines that are on.
export function wording(lines, { scope = 'project', idPrefix = 'gc' } = {}) {
  const on = lines.filter(l => l.on && (num(l.qty) || 0) > 0);
  const phrases = on.map(l => String(l.phrase || l.label).trim()).filter(Boolean);
  const joined = phrases.length > 1 ? `${phrases.slice(0, -1).join(', ')} and ${phrases[phrases.length - 1]}` : phrases[0] || '';
  return {
    description: joined ? `${joined.charAt(0).toUpperCase()}${joined.slice(1)} for this ${scope}.` : '',
    scope_items: on.map(l => ({ id: `${idPrefix}-${l.key}`, text: l.label })),
  };
}
