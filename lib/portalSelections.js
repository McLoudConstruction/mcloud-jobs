// Selection helpers for the customer chooser: price effect labels, the
// decide-by line, the "X of Y done" count, and the running price change.
import { daysBetween } from './portalRelative.js';

const whole = n => Math.abs(Number(n)).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(Math.abs(Number(n))) ? 0 : 2, maximumFractionDigits: 2 });

// "Included", "+$36", "-$20"
export function priceEffect(delta) {
  const n = Number(delta) || 0;
  if (n === 0) return 'Included';
  return `${n > 0 ? '+' : '-'}$${whole(n)}`;
}

// "Decide today" / "Decide by tomorrow" / "Decide within 4 days" / "Whenever you are ready"
export function decideByLabel(iso, today) {
  if (!iso) return 'Whenever you are ready';
  const n = daysBetween(today, iso);
  if (n < 0) return 'Please decide when you can';
  if (n === 0) return 'Decide today';
  if (n === 1) return 'Decide by tomorrow';
  if (n <= 14) return `Decide within ${n} days`;
  return `Decide within about ${Math.round(n / 7)} weeks`;
}

export function selectionState(s) {
  if (s.ordered_at) return 'ordered';
  if (s.selected_option_id && s.status === 'approved') return 'chosen';
  return 'open';
}

export const doneCount = list => ({ done: list.filter(s => selectionState(s) !== 'open').length, total: list.length });

// Sum of price effects for what the customer has chosen so far.
export function priceChange(selections, optionsBySelection) {
  return selections.reduce((sum, s) => {
    if (!s.selected_option_id) return sum;
    const o = (optionsBySelection[s.id] || []).find(x => x.id === s.selected_option_id);
    return sum + (Number(o?.price_delta) || 0);
  }, 0);
}

export const optionName = o => [o.brand, o.item, o.color].filter(Boolean).join(' ') || 'Option';
