// Pure rules for the paged estimate view (components/estimate/paged). Kept
// apart from React so they can be tested. The money is summarize().
import { compareChoices } from './estimateDocument.js';

export const VIEW_KEY = 'mcl-estimate-view';
const VIEWS = ['paged', 'scroll'];

// The link wins, then what this browser chose last, then the one page letter.
export function resolveView(search, saved) {
  const asked = new URLSearchParams(search || '').get('view');
  if (VIEWS.includes(asked)) return asked;
  return VIEWS.includes(saved) ? saved : 'scroll';
}

export function hasWorkSection(doc) {
  return doc.choices.length > 1 || doc.baseLines.length > 0 || doc.materials.length > 0
    || [...doc.choices, ...doc.options].some(x => x.lines.length > 0) || !!doc.generalConditions?.lines.length;
}

export function hasTimeSection(doc) {
  const warranty = !doc.signed && doc.company.warranty;
  return doc.timeline.length > 0 || doc.choices.some(c => c.durationDays) || doc.options.some(o => o.durationDays)
    || doc.assumptions.length > 0 || doc.exclusions.length > 0 || !!warranty;
}

// The label for the last section. It only promises signing or approving when
// that can happen from here.
export function lastLabel(doc, readOnly, cta) {
  if (readOnly || !cta || !doc.priced || !doc.sent) return 'Next step';
  return cta.mode === 'continue' ? 'Sign' : 'Approve';
}

// Sections with nothing to show are left out.
export function pagedSections(doc, { readOnly = false, cta = null } = {}) {
  const compare = doc.choices.length > 1;
  const list = [
    { id: 'overview', name: 'Overview', short: 'Overview' },
    { id: 'price', name: 'Your price', short: 'Price' },
  ];
  if (hasWorkSection(doc)) list.push({ id: 'included', name: compare || doc.choices.length ? "What's included" : 'What we will do', short: 'Included' });
  if (hasTimeSection(doc)) list.push({ id: 'timeline', name: 'Timeline & terms', short: 'Timeline' });
  const last = lastLabel(doc, readOnly, cta);
  list.push({ id: 'next', name: last, short: last === 'Next step' ? 'Next' : last });
  return list;
}

// Choices side by side: the lines that differ, and how many are the same.
export function differences(doc) {
  const rows = doc.choices.length > 1 ? compareChoices(doc) : [];
  return { different: rows.filter(r => !r.same), same: rows.filter(r => r.same) };
}

// Height still to be allowed for on the price screen, so that ticking an Option
// does not push the view out of the size it chose.
export function optionAllowance(doc, optionIds, rowHeight) {
  const picked = new Set(optionIds || []);
  return doc.options.filter(o => !picked.has(o.id)).length * rowHeight;
}
