import { isSentOutside, hasClientContract } from './outsideContract.js';

// Everything that happened on a job, newest first, from the records already kept.
// Pure.
const money = n => `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const short = (s, n = 90) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export const TIMELINE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'client', label: 'Client' },
  { key: 'sent', label: 'Sent' },
  { key: 'money', label: 'Money' },
];

export function buildTimeline({ job, questions = [], emails = [], opens = [], approvals = [], updates = [], photos = [], invoices = [], receipts = [], changeOrders = [], punch = [] } = {}) {
  const out = [];
  const add = (at, kind, text, source, dest) => at && out.push({ at: String(at), kind, text, source, dest });
  if (job) {
    add(job.created_at, 'system', 'Job created', 'Job', 'overview');
    add(job.proposal_sent_at, 'sent', isSentOutside(job) ? 'Estimate sent outside the platform' : 'Estimate sent', 'Estimate', 'scope');
    add(job.contract_sent_at, 'sent', 'Contract sent', 'Contract', 'contract');
    add(job.contract_finalized_at, 'done', hasClientContract(job) ? 'Client\'s contract signed' : 'Contract signed', 'Contract', 'contract');
    add(job.notice_to_owner_given_on && `${job.notice_to_owner_given_on}T18:00:00.000Z`, 'done', 'Notice to Owner given', 'Contract', 'contract');
    add(job.completed_at, 'done', 'Work completed', 'Job', 'punchList');
  }
  for (const q of questions) {
    if (q.sender === 'admin') add(q.created_at, 'sent', `Message sent: ${short(q.message)}`, 'Messages', 'messages');
    else add(q.created_at, 'client', `Client asked: ${short(q.message)}`, 'Messages', 'messages');
    if (q.response) add(q.responded_at, 'sent', `Replied: ${short(q.response)}`, 'Messages', 'messages');
  }
  for (const e of emails) {
    const inbound = e.direction === 'inbound';
    add(e.received_at, inbound ? 'client' : 'sent', `${inbound ? 'Email received' : 'Email sent'}: ${short(e.subject)}`, 'Email', 'email');
  }
  // One entry per visit, not per recorded event.
  const seen = new Set();
  for (const o of [...opens].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
    if (seen.has(o.session_key)) continue;
    seen.add(o.session_key);
    add(o.created_at, 'client', o.viewer === 'family' ? 'A family member opened the estimate' : 'Client opened the estimate', 'Estimate', 'scope');
  }
  for (const a of approvals) add(a.approved_at, 'done', `Estimate approved${a.total ? `, ${money(a.total)}` : ''}`, 'Estimate', 'scope');
  for (const u of updates) {
    if (u.is_internal) add(u.created_at, 'system', `Daily log: ${short(u.work_completed || u.issues_notes || u.next_steps)}`, 'Daily log', 'internalUpdates');
    else add(u.sent_at || u.created_at, u.sent_at ? 'sent' : 'system', `${u.sent_at ? 'Client update sent' : 'Client update drafted'}: ${short(u.work_completed)}`, 'Client update', 'updates');
  }
  const days = new Map();
  for (const p of photos) {
    const key = String(p.created_at).slice(0, 10);
    const row = days.get(key) || { count: 0, at: p.created_at };
    row.count += 1;
    if (String(p.created_at) > String(row.at)) row.at = p.created_at;
    days.set(key, row);
  }
  for (const { count, at } of days.values()) add(at, 'system', `${count} ${count === 1 ? 'photo' : 'photos'} added`, 'Photos', 'photos');
  for (const i of invoices) {
    add(i.sent_at, 'money', `Invoice sent, ${money(i.amount)}`, 'Invoices', 'draws');
    add(i.paid_at, 'money', `Invoice paid, ${money(i.amount)}`, 'Invoices', 'draws');
  }
  for (const r of receipts) add(r.created_at, 'money', `Receipt from ${r.vendor_name || 'a vendor'}, ${money(r.amount)}`, 'Costs', 'jobCosts');
  for (const c of changeOrders) {
    add(c.sent_at, 'money', `Change order sent, ${money(c.amount)}`, 'Change orders', 'changeOrders');
    add(c.approved_at || c.co_signatures?.owner?.signed_at, 'done', `Change order signed, ${money(c.amount)}`, 'Change orders', 'changeOrders');
  }
  for (const p of punch) add(p.created_at, 'system', `${p.kind === 'warranty' ? 'Warranty claim' : 'Punch item'}: ${short(p.title)}`, 'Punch list', p.kind === 'warranty' ? 'warranty' : 'punchList');
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function filterTimeline(items, filter) {
  if (filter === 'all') return items;
  if (filter === 'money') return items.filter(i => i.kind === 'money');
  return items.filter(i => i.kind === filter);
}
