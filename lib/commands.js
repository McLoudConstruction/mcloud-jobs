// Search and actions for the command bar. Pure.
import { PLACES } from './layoutNav.js';
import { jobHref } from './links.js';

const norm = s => String(s || '').toLowerCase();
const matches = (query, ...values) => {
  const hay = norm(values.filter(Boolean).join(' '));
  return norm(query).split(/\s+/).filter(Boolean).every(word => hay.includes(word));
};

// "estimate jane" opens Jane's estimate.
const VERBS = [
  { words: ['send estimate', 'preview'], label: 'Preview and send estimate', dest: 'proposals' },
  { words: ['estimate', 'add line'], label: 'Estimate', dest: 'scope' },
  { words: ['log receipt', 'receipt', 'cost'], label: 'Add a receipt', dest: 'jobCosts' },
  { words: ['daily log', 'log'], label: 'Daily log', dest: 'internalUpdates' },
  { words: ['photo'], label: 'Photos', dest: 'photos' },
  { words: ['sketch'], label: 'Sketch', dest: 'sketch' },
  { words: ['message', 'email'], label: 'Messages', dest: 'messages' },
  { words: ['invoice'], label: 'Invoices', dest: 'draws' },
  { words: ['schedule'], label: 'Schedule', dest: 'schedule' },
];

const jobText = j => `${j.customer_name || 'Unnamed customer'}${j.project_number ? ` · ${j.project_number}` : ''}`;

export function searchCommands(query, { jobs = [], people = [], items = [], canOpen = () => true } = {}, limit = 6) {
  const q = query.trim();
  const groups = [];
  const add = (title, results) => results.length && groups.push({ title, results: results.slice(0, limit) });

  if (q) {
    const verb = VERBS.flatMap(v => v.words.map(w => ({ v, w }))).sort((a, b) => b.w.length - a.w.length)
      .find(({ w }) => norm(q).startsWith(`${w} `));
    if (verb) {
      const rest = q.slice(verb.w.length).trim();
      add('Do', jobs.filter(j => matches(rest, j.customer_name, j.project_number, j.project_address))
        .map(j => ({ key: `do-${verb.v.dest}-${j.id}`, label: `${verb.v.label}: ${jobText(j)}`, sub: j.project_address || '', href: jobHref(j.id, verb.v.dest) })));
    }
    add('Projects', jobs.filter(j => matches(q, j.customer_name, j.project_number, j.project_address, j.property_name, j.job_type))
      .map(j => ({ key: `job-${j.id}`, label: jobText(j), sub: j.project_address || j.property_name || j.job_type || '', href: jobHref(j.id) })));
  }
  const pages = [
    { key: 'new-job', label: 'New job', sub: 'Start a lead or job', href: '/jobs/new' },
    ...PLACES.flatMap(p => p.pages.map(page => ({ key: page.href, label: page.label === p.label ? p.label : `${p.label}: ${page.label}`, sub: '', href: page.href }))),
  ].filter(p => canOpen(p.href) && (!q ? ['new-job', '/today', '/estimating/price-book', '/jobs/calendar'].includes(p.key) : matches(q, p.label)));
  add('Go to', pages);
  if (q) {
    if (canOpen('/customers')) add('People', people.filter(c => matches(q, c.name, c.first_name, c.last_name, c.contact_email, c.contact_phone))
      .map(c => ({ key: `person-${c.id}`, label: c.name || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.contact_email, sub: c.contact_email || c.contact_phone || '', href: `/customers/${c.id}` })));
    if (canOpen('/estimating/price-book')) add('Price book', items.filter(i => matches(q, i.name, i.trade))
      .map(i => ({ key: `item-${i.id}`, label: i.name, sub: `$${Number(i.unit_cost || 0).toFixed(2)}${i.unit ? ` per ${i.unit}` : ''}`, href: `/estimating/price-book?q=${encodeURIComponent(i.name)}` })));
  }
  return groups;
}
