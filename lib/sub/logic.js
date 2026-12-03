// What the subcontractor portal decides, kept apart from the screens so it can
// be tested. Nothing here reads the database.

export const OPEN_PUNCH = ['open', 'in_progress'];
const BLOCKING_DOCS = ['missing', 'expired', 'rejected', 'insufficient', 'pending'];

// Dates stored as plain days stay on that day in every time zone.
export function parseDay(value) {
  if (!value) return null;
  if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [y, m, d] = text.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const at = new Date(text);
  return Number.isNaN(at.getTime()) ? null : new Date(at.getFullYear(), at.getMonth(), at.getDate());
}

export function isoDay(date) {
  const d = parseDay(date);
  if (!d) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function daysFrom(today, value) {
  const a = parseDay(today);
  const b = parseDay(value);
  if (!a || !b) return null;
  return Math.round((b - a) / 86400000);
}

export function addDays(date, n) {
  const d = parseDay(date);
  d.setDate(d.getDate() + n);
  return d;
}

// ── Insurance and documents ──────────────────────────────────────────────
// 'ok' | 'expiring' | 'blocked' | 'unknown', with the documents behind it.
export function docState(summary) {
  if (!summary) return { state: 'unknown', blocking: [], expiring: [] };
  const required = summary.required || [];
  if (summary.overall === 'exempt') return { state: 'ok', blocking: [], expiring: [] };
  const blocking = required.filter(r => BLOCKING_DOCS.includes(r.status));
  const expiring = required.filter(r => r.status === 'expiring');
  // A renewal already waiting for review is the office's move, not the sub's.
  const state = blocking.length ? 'blocked' : expiring.length ? 'expiring' : 'ok';
  return { state, blocking, expiring };
}

// ── Lien waivers ─────────────────────────────────────────────────────────
export function waiversFor(workOrder, waivers) {
  return (waivers || []).filter(w => w.status !== 'void' && (
    w.work_order_id === workOrder.id
    || (!w.work_order_id && w.job_id === workOrder.job_id)
  ));
}

export function waiverState(list) {
  const asked = list.find(w => w.status === 'requested');
  if (asked) return { state: 'sign', waiver: asked };
  const questioned = list.find(w => w.status === 'rejected');
  if (questioned) return { state: 'questioned', waiver: questioned };
  const signed = list.find(w => w.status === 'signed' || w.status === 'waived');
  if (signed) return { state: 'signed', waiver: signed };
  return { state: 'none', waiver: null };
}

// ── Path to payment ──────────────────────────────────────────────────────
// Six steps for one work order, Owner/Manager only. state per step:
//   done     finished
//   now      the sub's next move
//   required the sub must fix this before payment (expired documents)
//   waiting  with McLoud Construction
//   later    not reached yet
export function pathToPayment(workOrder, { waivers = [], summary = null } = {}) {
  const status = workOrder.status;
  const paid = status === 'paid';
  const signed = paid || !!workOrder.accepted_at || ['accepted', 'completed', 'invoiced'].includes(status);
  const worked = paid || ['completed', 'invoiced'].includes(status) || workOrder.field_progress === 'completed';
  const invoiced = paid || status === 'invoiced' || !!workOrder.sub_invoice_uploaded_at;
  const waiver = waiverState(waiversFor(workOrder, waivers));
  const docs = docState(summary);

  const steps = [];
  const add = (key, state, extra = {}) => steps.push({ key, state, ...extra });

  add('sign', signed ? 'done' : status === 'issued' ? 'now' : 'later', { date: workOrder.accepted_at || null });
  add('work', worked ? 'done' : signed ? 'now' : 'later');
  add('invoice', invoiced ? 'done' : signed && worked ? 'now' : 'later', { date: workOrder.sub_invoice_uploaded_at || null });

  if (paid) add('waiver', 'done', { waiver: waiver.waiver });
  else if (waiver.state === 'sign') add('waiver', 'now', { waiver: waiver.waiver });
  else if (waiver.state === 'questioned') add('waiver', 'waiting', { waiver: waiver.waiver, note: 'questioned' });
  else if (waiver.state === 'signed') add('waiver', 'done', { waiver: waiver.waiver });
  else add('waiver', 'later', { note: invoiced ? 'officeSends' : null });

  if (paid) add('docs', 'done');
  else if (docs.state === 'blocked') {
    const allWaiting = docs.blocking.every(d => d.status === 'pending');
    add('docs', allWaiting ? 'waiting' : 'required', { docs: docs.blocking });
  } else if (docs.state === 'unknown') add('docs', 'later');
  else add('docs', 'done', { docs: docs.expiring, note: docs.state === 'expiring' ? 'expiring' : null });

  const ready = steps.every(s => s.state === 'done');
  add('paid', paid ? 'done' : ready ? 'waiting' : 'later', { date: workOrder.paid_at || null });
  return steps;
}

// ── Bids ─────────────────────────────────────────────────────────────────
export function bidState(rfp) {
  if (rfp.status === 'awarded') return 'won';
  if (rfp.status === 'not_awarded') return 'lost';
  if (rfp.rfp_status && rfp.rfp_status !== 'open') return 'closed';
  if (rfp.passed_at) return 'passed';
  if (rfp.responded_at) return 'sent';
  return 'due';
}

// ── One list of work: bids, work orders, punch items ─────────────────────
export function workOrderStep(wo, role) {
  if (wo.status === 'issued') return role === 'admin' ? 'toSign' : 'notSigned';
  if (wo.status === 'declined') return 'declined';
  if (wo.status === 'paid') return 'paid';
  if (wo.status === 'invoiced') return 'inReview';
  if (role === 'admin' && wo.sub_invoice_uploaded_at) return 'invoiceSent';
  if (wo.status === 'completed' || wo.field_progress === 'completed') return role === 'admin' ? 'toInvoice' : 'workDone';
  if (wo.field_progress === 'in_progress') return 'inProgress';
  return 'accepted';
}

export function isFinished(kind, step) {
  if (kind === 'order') return ['paid', 'declined'].includes(step);
  if (kind === 'bid') return ['won', 'lost', 'closed', 'passed'].includes(step);
  return ['verified', 'declined', 'resolved'].includes(step);
}

const NEEDS = { order: ['toSign', 'toInvoice'], bid: ['due'], punch: ['open', 'in_progress'] };

export function workList({ workOrders = [], rfps = [], punch = [], role }) {
  const admin = role === 'admin';
  const rows = [];
  for (const wo of workOrders) {
    const step = workOrderStep(wo, role);
    rows.push({ kind: 'order', id: wo.id, jobId: wo.job_id, step, title: wo.description, trade: wo.trade, date: wo.due_date, amount: admin ? wo.amount : null, sort: wo.created_at });
  }
  if (admin) for (const r of rfps) {
    const step = bidState(r);
    rows.push({ kind: 'bid', id: r.id, jobId: r.job_id, job: r, step, title: r.title, date: r.expected_by, amount: r.proposal_amount, sort: r.sent_at });
  }
  for (const p of punch) {
    rows.push({ kind: 'punch', id: p.id, jobId: p.job_id, step: p.status, title: p.title, date: p.due_date, urgent: p.priority === 'urgent', warranty: p.kind === 'warranty', sort: p.created_at, item: p });
  }
  for (const row of rows) {
    row.finished = isFinished(row.kind, row.step);
    row.needsYou = NEEDS[row.kind].includes(row.step);
  }
  const rank = r => (r.finished ? 2 : r.needsYou ? 0 : 1);
  return rows.sort((a, b) => rank(a) - rank(b)
    || String(a.date || '9999').localeCompare(String(b.date || '9999'))
    || String(b.sort || '').localeCompare(String(a.sort || '')));
}

// ── Today ────────────────────────────────────────────────────────────────
// Everything waiting on this login, most pressing first.
export function todoList({ role, today, workOrders = [], rfps = [], waivers = [], punch = [], requests = [], summary = null, unread = 0 }) {
  const items = [];
  const admin = role === 'admin';
  const add = (type, weight, extra) => items.push({ type, weight, ...extra });

  if (admin) {
    const docs = docState(summary);
    for (const d of docs.blocking.filter(x => x.status !== 'pending')) add('docFix', 1, { key: `doc-${d.doc_type}`, doc: d });
    for (const d of docs.expiring) add('docExpiring', 6, { key: `doc-${d.doc_type}`, doc: d, date: d.expires_at || null });
    for (const wo of workOrders.filter(w => w.status === 'issued')) add('signOrder', 2, { key: `sign-${wo.id}`, workOrder: wo, date: wo.due_date });
    for (const r of rfps.filter(x => bidState(x) === 'due')) {
      const left = r.expected_by ? daysFrom(today, r.expected_by) : null;
      add('bid', left !== null && left <= 2 ? 2 : 4, { key: `bid-${r.id}`, rfp: r, date: r.expected_by, daysLeft: left });
    }
    for (const w of waivers.filter(x => x.status === 'requested')) add('waiver', 3, { key: `waiver-${w.id}`, waiver: w, date: w.due_date });
    for (const wo of workOrders.filter(w => workOrderStep(w, role) === 'toInvoice')) add('invoice', 5, { key: `inv-${wo.id}`, workOrder: wo });
  }
  for (const r of requests.filter(x => x.status === 'suggested')) add('newTime', 2, { key: `time-${r.id}`, request: r, date: r.suggested_date });
  const openPunch = punch.filter(p => OPEN_PUNCH.includes(p.status));
  for (const p of openPunch) {
    const left = p.due_date ? daysFrom(today, p.due_date) : null;
    add('punch', p.priority === 'urgent' || (left !== null && left <= 1) ? 3 : 5, { key: `punch-${p.id}`, punch: p, date: p.due_date, daysLeft: left });
  }
  if (unread > 0) add('messages', 4, { key: 'messages', count: unread });

  return items.sort((a, b) => a.weight - b.weight || String(a.date || '9999').localeCompare(String(b.date || '9999')) || a.key.localeCompare(b.key));
}

// ── Schedule ─────────────────────────────────────────────────────────────
// Dated entries from today forward, one row per scheduled stretch or event.
export function agenda({ today, phases = [], events = [], requests = [], days = 60 }) {
  const start = parseDay(today);
  const end = addDays(start, days);
  const rows = [];
  for (const p of phases) {
    const from = parseDay(p.start_date);
    const to = parseDay(p.end_date) || from;
    if (!from || to < start || from > end) continue;
    rows.push({ type: 'phase', id: p.id, jobId: p.job_id, label: p.label, trade: p.trade, from: isoDay(from), to: isoDay(to), on: isoDay(from < start ? start : from), ongoing: from <= start });
  }
  for (const e of events) {
    const on = parseDay(e.event_date);
    if (!on || on < start || on > end) continue;
    rows.push({ type: 'event', id: e.id, jobId: e.job_id, eventType: e.event_type, label: e.description, on: isoDay(on), time: e.event_time || null });
  }
  for (const r of requests) {
    const on = parseDay(r.requested_date);
    if (!on || on < start || r.status !== 'pending') continue;
    rows.push({ type: 'request', id: r.id, jobId: r.job_id, eventType: r.event_type, label: r.description, on: isoDay(on), time: r.requested_time || null });
  }
  return rows.sort((a, b) => a.on.localeCompare(b.on) || String(a.time || '').localeCompare(String(b.time || '')));
}

export function onDay(day, { phases = [], events = [], requests = [] }) {
  const iso = isoDay(day);
  return {
    phases: phases.filter(p => p.start_date <= iso && (p.end_date || p.start_date) >= iso),
    events: events.filter(e => e.event_date === iso),
    requests: requests.filter(r => r.requested_date === iso && r.status === 'pending'),
  };
}

export function monthWeeks(month) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  let cursor = addDays(first, -first.getDay());
  const weeks = [];
  while (cursor <= last) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(cursor, i)));
    cursor = addDays(cursor, 7);
  }
  return weeks;
}

// The job a crew login should see first: one being worked today, then one
// under way, then the next to start.
export function currentWork({ today, workOrders = [], phases = [] }) {
  const live = workOrders.filter(w => ['accepted', 'completed'].includes(w.status) && w.field_progress !== 'completed');
  if (!live.length) return null;
  const { phases: now } = onDay(today, { phases });
  const scheduled = live.find(w => now.some(p => p.job_id === w.job_id && (!p.trade || !w.trade || p.trade === w.trade)));
  if (scheduled) return { workOrder: scheduled, today: true };
  const started = live.find(w => w.field_progress === 'in_progress');
  if (started) return { workOrder: started, today: false };
  const next = [...live].sort((a, b) => nextStart(a, phases, today).localeCompare(nextStart(b, phases, today)))[0];
  return { workOrder: next, today: false };
}

function nextStart(wo, phases, today) {
  const iso = isoDay(today);
  return phases.filter(p => p.job_id === wo.job_id && p.start_date >= iso).map(p => p.start_date).sort()[0] || '9999';
}

// ── Pay ──────────────────────────────────────────────────────────────────
export function paySummary({ workOrders = [], waivers = [], today }) {
  const value = w => Number(w.invoiced_amount ?? w.amount ?? 0);
  const year = parseDay(today).getFullYear();
  const paid = workOrders.filter(w => w.status === 'paid')
    .sort((a, b) => String(b.paid_at || '').localeCompare(String(a.paid_at || '')));
  const open = workOrders.filter(w => ['accepted', 'completed', 'invoiced'].includes(w.status));
  const needsInvoice = open.filter(w => workOrderStep(w, 'admin') === 'toInvoice');
  const withOffice = open.filter(w => w.status === 'invoiced' || w.sub_invoice_uploaded_at);
  const working = open.filter(w => !needsInvoice.includes(w) && !withOffice.includes(w));
  const sum = list => Math.round(list.reduce((t, w) => t + value(w), 0) * 100) / 100;
  return {
    needsInvoice,
    withOffice,
    working,
    paid,
    toSign: waivers.filter(w => w.status === 'requested'),
    pastWaivers: waivers.filter(w => w.status !== 'requested' && w.status !== 'void'),
    waitingTotal: sum([...needsInvoice, ...withOffice]),
    paidThisYear: sum(paid.filter(w => w.paid_at && new Date(w.paid_at).getFullYear() === year)),
  };
}

export function amountMatches(typed, amount) {
  const clean = String(typed || '').replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return false;
  return Number(clean) === Number(amount);
}
