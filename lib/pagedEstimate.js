// Pure rules for the paged estimate view (components/estimate/paged). Kept
// apart from React so they can be tested. The money is summarize().
import { compareChoices } from './estimateDocument.js';

// A new name, so a choice saved while the letter was the default is not carried over.
export const VIEW_KEY = 'mcl-estimate-pages';
const VIEWS = ['paged', 'scroll'];

// The link wins, then what this browser chose last, then page by page.
export function resolveView(search, saved) {
  const asked = new URLSearchParams(search || '').get('view');
  if (VIEWS.includes(asked)) return asked;
  return VIEWS.includes(saved) ? saved : 'paged';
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
    // Who we are and how it works comes first, as in the PDF. Left off once signed.
    ...(doc.signed ? [] : [{ id: 'about', name: 'About us', short: 'About' }]),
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

const joinOr = list => (list.length > 2 ? `${list.slice(0, -1).join(', ')}, or ${list[list.length - 1]}` : list.join(' or '));
const COUNT = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
const count = n => COUNT[n] || String(n);

// The first page's quick facts. No prices. Rows with nothing to say are left out.
export function glance(doc, lengthOf, lengthFor) {
  const rows = [];
  if (doc.projectAddress) rows.push({ key: 'Where', text: doc.projectAddress });
  const ways = doc.choices.length > 1 ? `${count(doc.choices.length)} ways to do the work` : '';
  const adds = doc.options.length ? `${count(doc.options.length)} ${doc.choices.length || doc.baseLines.length ? 'optional add-on' : 'part'}${doc.options.length > 1 ? 's' : ''}${doc.choices.length || doc.baseLines.length ? '' : ' to pick from'}` : '';
  const work = doc.scopes ? [`${count(doc.scopes.length)} scope${doc.scopes.length > 1 ? 's' : ''}, pick any or all`] : [ways, adds].filter(Boolean);
  if (work.length) rows.push({ key: 'Work', text: work[0], note: work.slice(1).join(', ').toLowerCase() });
  const scope = doc.scopes ? doc.scopes.map(s => s.name) : doc.baseLines.length ? doc.baseLines.map(l => l.text)
    : doc.choices.length ? doc.choices.map(c => [c.tag, c.name !== c.tag && c.name].filter(Boolean).join(': '))
      : doc.options.map(o => o.label);
  const named = scope.filter(Boolean);
  if (named.length) rows.push({ key: doc.choices.length && !doc.baseLines.length ? 'Choices' : 'Scope', list: named.slice(0, 4), more: Math.max(0, named.length - 4) });
  const times = doc.choices.map(c => ({ tag: c.tag, length: lengthFor(c) })).filter(t => t.length);
  const time = times.length > 1 ? joinOr(times.map((t, i) => `${i ? t.length.charAt(0).toLowerCase() + t.length.slice(1) : t.length} (${t.tag})`)) : times[0]?.length || lengthOf;
  if (time) rows.push({ key: 'Time', text: `${time} on site`, note: doc.signed ? '' : 'Your start date is confirmed after you sign.' });
  return rows;
}
