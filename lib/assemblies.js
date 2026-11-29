import { KIT_CATEGORIES, categoryLabel } from './kits.js';

export const ASSEMBLY_TIERS = [
  { key: 'low', label: 'Low' },
  { key: 'medium', label: 'Medium' },
  { key: 'high', label: 'High' },
];

export const tierLabel = key => ASSEMBLY_TIERS.find(t => t.key === key)?.label || '';

// Categories to show: the built in ones plus any others already stored.
export function allCategories(templates) {
  const known = KIT_CATEGORIES.map(c => c.key);
  const extra = [...new Set((templates || []).map(t => t.category))].filter(c => c && !known.includes(c));
  return [...known, ...extra].map(key => ({ key, label: categoryLabel(key) }));
}

// "Aging in place bathroom", or the tier name for the Low, Medium, High sets.
export function templateName(t) {
  return t.tier ? tierLabel(t.tier) : t.label;
}
