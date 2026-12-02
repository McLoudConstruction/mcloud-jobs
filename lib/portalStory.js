// One dated feed for the Story tab, merged from what a customer may see:
// sent progress updates (with that day's photos), photos on their own,
// payments, and change orders. Newest first. Each entry:
// { id, kind, at, day, title, body, photos[], author, context, group }
// group is the filter it belongs to: 'updates' | 'photos' | 'papers' | 'money'.
import { firstSentence } from './portalNow.js';

const dayOf = iso => String(iso || '').slice(0, 10);
const money = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const AUTHOR = 'Stachys';
export const STORY_FILTERS = [
  { key: 'all', label: 'Everything' },
  { key: 'photos', label: 'Photos' },
  { key: 'papers', label: 'Papers' },
  { key: 'money', label: 'Money' },
];

export function buildStory({ updates = [], photos = [], invoices = [], changeOrders = [], startDate = null }) {
  const entries = [];
  const photosByDay = new Map();
  for (const p of photos) {
    const d = dayOf(p.created_at);
    if (!photosByDay.has(d)) photosByDay.set(d, []);
    photosByDay.get(d).push(p);
  }
  const usedDays = new Set();

  for (const u of updates) {
    const at = u.sent_at || u.created_at;
    const day = dayOf(u.update_date || at);
    const mine = photosByDay.get(day) || [];
    if (mine.length) usedDays.add(day);
    const title = u.headline || firstSentence(u.work_completed) || 'Project update';
    const rest = [u.work_completed && u.work_completed.trim() !== title ? u.work_completed : '', u.upcoming_work ? `Coming up: ${u.upcoming_work}` : '', u.issues_notes].filter(Boolean).join('\n\n');
    entries.push({ id: `u-${u.id}`, kind: 'update', group: 'updates', at, day, title, body: rest, photos: mine, author: AUTHOR, context: { kind: 'update', id: u.id, label: title } });
  }
  for (const [day, list] of photosByDay) {
    if (usedDays.has(day)) continue;
    entries.push({ id: `p-${day}`, kind: 'photos', group: 'photos', at: list[0].created_at, day, title: `${list.length} new photo${list.length === 1 ? '' : 's'}`, body: '', photos: list, author: AUTHOR, context: null });
  }
  for (const i of invoices) {
    if (i.status === 'paid' && i.paid_at) entries.push({ id: `i-${i.id}`, kind: 'payment', group: 'money', at: i.paid_at, day: dayOf(i.paid_at), title: `Payment received, ${money(i.amount)}`, body: i.description || '', photos: [], author: null, context: { kind: 'invoice', id: i.id, label: i.description || 'Payment' } });
    else if (i.status === 'sent' && i.sent_at) entries.push({ id: `s-${i.id}`, kind: 'invoice', group: 'money', at: i.sent_at, day: dayOf(i.sent_at), title: `Invoice sent, ${money(i.amount)}`, body: i.description || '', photos: [], author: null, context: { kind: 'invoice', id: i.id, label: i.description || 'Invoice' } });
  }
  for (const c of changeOrders) {
    if (!c.sent_at) continue;
    const label = c.description || 'Change order';
    if (c.approved_at) entries.push({ id: `ca-${c.id}`, kind: 'change_approved', group: 'papers', at: c.approved_at, day: dayOf(c.approved_at), title: `Change approved, ${money(c.amount)}`, body: label, photos: [], author: null, context: { kind: 'change_order', id: c.id, label } });
    if (c.declined_at) entries.push({ id: `cd-${c.id}`, kind: 'change_declined', group: 'papers', at: c.declined_at, day: dayOf(c.declined_at), title: 'Change declined', body: label, photos: [], author: null, context: { kind: 'change_order', id: c.id, label } });
    entries.push({ id: `cs-${c.id}`, kind: 'change_sent', group: 'papers', at: c.sent_at, day: dayOf(c.sent_at), title: `${c.is_mandatory ? 'Required change' : 'Change'} sent for your review, ${money(c.amount)}`, body: label, photos: [], author: null, context: { kind: 'change_order', id: c.id, label } });
  }
  entries.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  // A day rail ("DAY 6") only when a start date is set and the entry is a work update.
  return entries.map(e => ({ ...e, dayNumber: startDate && e.group === 'updates' && e.day >= startDate ? workDay(startDate, e.day) : null }));
}

function workDay(startIso, dayIso) {
  let n = 0;
  const cur = new Date(`${startIso}T12:00:00`);
  const end = new Date(`${dayIso}T12:00:00`);
  while (cur <= end) { const d = cur.getDay(); if (d !== 0 && d !== 6) n++; cur.setDate(cur.getDate() + 1); }
  return n || null;
}

export const filterStory = (entries, key) => (key === 'all' ? entries : entries.filter(e => e.group === key));
