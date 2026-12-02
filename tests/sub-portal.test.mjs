import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { checkTeammatePasswordTarget, cleanEmail, exactPattern } from '../lib/sub/teamPassword.js';
import { shapeWorkOrder, shapeWorkOrders, loadWorkOrders, pickMembership, loadMemberships } from '../lib/sub/data.js';
import { pathToPayment, docState, todoList, workList, paySummary, amountMatches, bidState, agenda, currentWork, workOrderStep, daysFrom } from '../lib/sub/logic.js';
import { WORDS, translate } from '../lib/sub/i18n.js';

// A stand in for the database: each table answers with the rows that match.
function fake({ tables = {}, errors = {}, userId = null, user = null, rpcError = null }) {
  const asked = [];
  const from = table => {
    const filters = [];
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (c, v) => { filters.push(r => r[c] === v); return q; },
      ilike: (c, v) => { const plain = v.replace(/\\(.)/g, '$1').toLowerCase(); filters.push(r => String(r[c] || '').toLowerCase() === plain); return q; },
      then: (ok, bad) => { asked.push(table); return Promise.resolve(errors[table] ? { data: null, error: errors[table] } : { data: (tables[table] || []).filter(r => filters.every(f => f(r))), error: null }).then(ok, bad); },
    };
    return q;
  };
  return { asked, from, rpc: async () => ({ data: userId, error: rpcError }), auth: { admin: { getUserById: async () => ({ data: { user }, error: null }) } } };
}

const roster = [
  { company_id: 'c1', role: 'admin', email: 'boss@sub.test' },
  { company_id: 'c1', role: 'crew', email: 'crew@sub.test' },
  { company_id: 'c1', role: 'crew', email: 'stachys@mcloud.test' },
  { company_id: 'c1', role: 'crew', email: 'shared@sub.test' },
  { company_id: 'c2', role: 'admin', email: 'shared@sub.test' },
  { company_id: 'c2', role: 'admin', email: 'other@else.test' },
];
const check = (opts, callerEmail, targetEmail) => checkTeammatePasswordTarget(fake({ ...opts, tables: { sub_portal_users: roster, ...opts.tables } }), { callerEmail, targetEmail });

test('an Owner or Manager may set a password for their own crew', async () => {
  assert.deepEqual(await check({}, 'Boss@sub.test', 'CREW@sub.test'), { ok: true, email: 'crew@sub.test', userId: null });
});

test('a staff address added to a sub team cannot have its password set', async () => {
  const r = await check({ tables: { staff_users: [{ id: 1, email: 'stachys@mcloud.test' }] } }, 'boss@sub.test', 'stachys@mcloud.test');
  assert.equal(r.ok, false);
  assert.equal(r.status, 403);
});

test('a customer address, a shared login or a role on the login is refused', async () => {
  for (const tables of [{ portal_accounts: [{ id: 1, email: 'crew@sub.test' }] }, { job_portal_access: [{ id: 1, email: 'crew@sub.test' }] }, { jobs: [{ id: 1, customer_email: 'crew@sub.test' }] }, { jobs: [{ id: 1, billing_email: 'crew@sub.test' }] }]) {
    assert.equal((await check({ tables }, 'boss@sub.test', 'crew@sub.test')).ok, false);
  }
  assert.equal((await check({}, 'boss@sub.test', 'shared@sub.test')).ok, false);
  assert.equal((await check({ userId: 'u1', user: { app_metadata: { role: 'admin' } } }, 'boss@sub.test', 'crew@sub.test')).ok, false);
  assert.deepEqual(await check({ userId: 'u1', user: { app_metadata: {} } }, 'boss@sub.test', 'crew@sub.test'), { ok: true, email: 'crew@sub.test', userId: 'u1' });
});

test('crew, outsiders and wildcard addresses are refused, and a failed check changes nothing', async () => {
  assert.equal((await check({}, 'crew@sub.test', 'boss@sub.test')).status, 403);
  assert.equal((await check({}, 'boss@sub.test', 'other@else.test')).status, 403);
  assert.equal((await check({}, 'boss@sub.test', '*@sub.test')).status, 400);
  assert.equal(cleanEmail('a b@x.test'), null);
  assert.equal(exactPattern('a_b%@x'), 'a\\_b\\%@x');
  const quiet = console.error;
  console.error = () => {};
  const r = await check({ errors: { staff_users: { message: 'down' } } }, 'boss@sub.test', 'crew@sub.test');
  console.error = quiet;
  assert.equal(r.status, 500);
});

const order = (extra = {}) => ({ id: 'w1', job_id: 'j1', company_id: 'c1', status: 'accepted', accepted_at: '2026-11-01', amount: 1000, description: 'Roof', created_at: '2026-10-01', ...extra });

test('crew never see money, and drafts never reach a sub', () => {
  const crew = shapeWorkOrder(order({ status: 'paid', paid_at: 'x', invoiced_amount: 900, sub_invoice_filename: 'a.pdf', sub_signature: {} }), 'crew');
  assert.equal(crew.amount, null);
  assert.equal(crew.invoiced_amount, null);
  assert.equal(crew.paid_at, null);
  assert.equal(crew.sub_invoice_filename, null);
  assert.equal(crew.status, 'completed');
  assert.equal(crew.progress_open, false);
  assert.equal(shapeWorkOrders([order({ status: 'draft' }), order()], 'admin').length, 1);
});

test('work orders still load before the new view exists', async () => {
  const db = fake({ tables: { work_orders: [order(), order({ id: 'w2', status: 'draft' })] }, errors: { sub_work_orders: { code: 'PGRST205', message: 'not in the schema cache' } } });
  const list = await loadWorkOrders(db, 'c1', 'crew');
  assert.deepEqual(list.map(w => [w.id, w.amount]), [['w1', null]]);
  await assert.rejects(loadWorkOrders(fake({ errors: { sub_work_orders: { code: '500', message: 'boom' } } }), 'c1', 'crew'), /boom/);
});

test('the Owner login comes first when an email is on two companies', async () => {
  const db = fake({ tables: { sub_portal_users: [
    { company_id: 'a', role: 'crew', email: 'x@y.test', companies: { id: 'a', company_name: 'Alpha' } },
    { company_id: 'b', role: 'admin', email: 'x@y.test', companies: { id: 'b', company_name: 'Beta' } },
  ] } });
  const list = await loadMemberships(db, 'X@y.test');
  assert.equal(pickMembership(list, null).company_id, 'b');
  assert.equal(pickMembership(list, 'a').company_id, 'a');
});

const stateOf = steps => Object.fromEntries(steps.map(s => [s.key, s.state]));
const expired = { overall: 'noncompliant', required: [{ doc_type: 'coi_gl', status: 'expired' }] };
const fine = { overall: 'compliant', required: [{ doc_type: 'coi_gl', status: 'ok' }] };

test('expired documents are a required step on the path to payment', () => {
  const wo = order({ status: 'invoiced', sub_invoice_uploaded_at: '2026-11-20' });
  const signed = [{ id: 'l1', work_order_id: 'w1', status: 'signed' }];
  const blocked = stateOf(pathToPayment(wo, { waivers: signed, summary: expired }));
  assert.equal(blocked.docs, 'required');
  assert.equal(blocked.paid, 'later');
  const clear = stateOf(pathToPayment(wo, { waivers: signed, summary: fine }));
  assert.deepEqual([clear.docs, clear.paid], ['done', 'waiting']);
  const pending = stateOf(pathToPayment(wo, { waivers: signed, summary: { required: [{ doc_type: 'w9', status: 'pending' }] } }));
  assert.equal(pending.docs, 'waiting');
});

test('the path follows signing, work, invoice and waiver', () => {
  assert.deepEqual(stateOf(pathToPayment(order({ status: 'issued', accepted_at: null }), { summary: fine })), { sign: 'now', work: 'later', invoice: 'later', waiver: 'later', docs: 'done', paid: 'later' });
  const done = stateOf(pathToPayment(order({ field_progress: 'completed' }), { summary: fine, waivers: [{ id: 'l', job_id: 'j1', work_order_id: null, status: 'requested' }] }));
  assert.deepEqual([done.work, done.invoice, done.waiver], ['done', 'now', 'now']);
  assert.ok(pathToPayment(order({ status: 'paid' }), { summary: expired }).every(s => s.state === 'done'));
});

test('documents: exempt is fine, a renewal on the way is not asked for again', () => {
  assert.equal(docState({ overall: 'exempt', required: [] }).state, 'ok');
  assert.equal(docState(null).state, 'unknown');
  const items = todoList({ role: 'admin', today: '2026-12-02', summary: { required: [{ doc_type: 'w9', status: 'pending' }] } });
  assert.equal(items.length, 0);
});

test('today puts documents, signing and close bids first, and shows crew no money items', () => {
  const input = {
    today: '2026-12-02', summary: expired, unread: 2,
    workOrders: [order({ id: 'a', status: 'issued' }), order({ id: 'b', field_progress: 'completed' })],
    rfps: [{ id: 'r', status: 'viewed', rfp_status: 'open', expected_by: '2026-12-03' }, { id: 'p', status: 'viewed', rfp_status: 'open', passed_at: 'x' }],
    waivers: [{ id: 'l', status: 'requested' }],
    punch: [{ id: 'q', status: 'open', priority: 'normal' }],
  };
  const types = todoList({ ...input, role: 'admin' }).map(i => i.type);
  assert.equal(types[0], 'docFix');
  assert.deepEqual([...types].sort(), ['bid', 'docFix', 'invoice', 'messages', 'punch', 'signOrder', 'waiver']);
  assert.ok(types.indexOf('signOrder') < types.indexOf('invoice'));
  assert.deepEqual(todoList({ ...input, role: 'crew' }).map(i => i.type).sort(), ['messages', 'punch']);
});

test('one work list: what needs you first, finished last, no bids for crew', () => {
  const rows = workList({ role: 'crew', workOrders: [order({ id: 'p', status: 'paid' }), order()], rfps: [{ id: 'r' }], punch: [{ id: 'q', status: 'open', title: 'Fix' }] });
  assert.deepEqual(rows.map(r => r.id), ['q', 'w1', 'p']);
  assert.ok(rows.every(r => r.amount == null));
  assert.equal(workOrderStep(order({ sub_invoice_uploaded_at: 'x' }), 'admin'), 'invoiceSent');
  assert.equal(bidState({ status: 'viewed', rfp_status: 'closed' }), 'closed');
});

test('pay totals and the typed waiver amount', () => {
  const pay = paySummary({ today: '2026-12-02', workOrders: [
    order({ id: 'a', status: 'completed', amount: 100.1 }),
    order({ id: 'b', status: 'invoiced', amount: 200, invoiced_amount: 180.2 }),
    order({ id: 'c', status: 'paid', amount: 50, paid_at: '2026-03-01T12:00:00Z' }),
    order({ id: 'd', status: 'paid', amount: 70, paid_at: '2025-03-01T12:00:00Z' }),
    order({ id: 'e', status: 'accepted' }),
  ] });
  assert.equal(pay.waitingTotal, 280.3);
  assert.equal(pay.paidThisYear, 50);
  assert.deepEqual(pay.working.map(w => w.id), ['e']);
  assert.equal(amountMatches('$4,200.00', 4200), true);
  assert.equal(amountMatches('4200.01', 4200), false);
  assert.equal(amountMatches('', 0), false);
});

test('days stay the same day, and crew see the job scheduled today', () => {
  assert.equal(daysFrom('2026-12-02', '2026-12-02'), 0);
  const list = agenda({ today: '2026-12-02', phases: [{ id: 1, job_id: 'j', start_date: '2026-11-30', end_date: '2026-12-04' }], events: [{ id: 2, event_date: '2026-12-01' }], requests: [], days: 7 });
  assert.deepEqual(list.map(a => [a.type, a.on, a.ongoing]), [['phase', '2026-12-02', true]]);
  const now = currentWork({ today: '2026-12-02', workOrders: [order({ id: 'x', job_id: 'k' }), order({ id: 'y' })], phases: [{ job_id: 'j1', start_date: '2026-12-02', end_date: '2026-12-02' }] });
  assert.deepEqual([now.workOrder.id, now.today], ['y', true]);
});

const holes = s => (s.match(/\{\w+\}/g) || []).sort().join();

test('every phrase is in both languages, with the same blanks and no dashes', () => {
  for (const [key, [en, es]] of Object.entries(WORDS)) {
    if (key !== 'consentMeaning') assert.ok(en && es, key);
    assert.equal(holes(en), key === 'consentMeaning' ? '' : holes(es), key);
    assert.doesNotMatch(en + es, /[–—]|McLoud's/, key);
  }
  assert.equal(translate('es', 'dueOn', { date: '3 dic' }), 'Vence 3 dic');
});

test('every phrase a screen asks for exists', () => {
  const dir = new URL('../components/sub2/', import.meta.url);
  const missing = [];
  for (const name of readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const src = readFileSync(new URL(name, dir), 'utf8');
    for (const m of src.matchAll(/\bt\(\s*'([A-Za-z0-9_]+)'/g)) if (!WORDS[m[1]]) missing.push(`${name}: ${m[1]}`);
    for (const m of src.matchAll(/\bt\([^()]*\?\s*'([A-Za-z0-9_]+)'\s*:\s*'([A-Za-z0-9_]+)'\s*[),]/g)) for (const k of [m[1], m[2]]) if (!WORDS[k]) missing.push(`${name}: ${k}`);
  }
  const families = {
    path: ['sign', 'work', 'invoice', 'waiver', 'docs', 'paid'], state: ['done', 'now', 'required', 'waiting', 'later'],
    step: ['toSign', 'notSigned', 'accepted', 'inProgress', 'workDone', 'toInvoice', 'invoiceSent', 'inReview', 'paid', 'declined', 'due', 'sent', 'passed', 'won', 'lost', 'closed', 'open', 'in_progress', 'resolved', 'verified', 'punchDeclined'],
    next: ['toSign', 'toInvoice', 'due', 'open', 'in_progress', 'view'], progress: ['not_started', 'in_progress', 'completed'],
    dst: ['ok', 'expiring', 'expired', 'missing', 'pending', 'rejected', 'insufficient'], doc: ['w9', 'coi_gl', 'coi_wc', 'coi_auto', 'license', 'other'],
    wst: ['requested', 'signed', 'rejected', 'waived', 'void'], req: ['pending', 'approved', 'declined'],
    waiver: ['conditional_progress', 'unconditional_progress', 'conditional_final', 'unconditional_final'],
    event: ['meeting', 'bid_walk', 'site_visit', 'inspection', 'other'],
  };
  for (const [prefix, keys] of Object.entries(families)) for (const k of keys) if (!WORDS[`${prefix}_${k}`]) missing.push(`${prefix}_${k}`);
  for (const k of ['won', 'lost', 'closed']) assert.ok(WORDS[k]);
  assert.deepEqual(missing, []);
});

test('the public application cannot be written over once sent in', () => {
  const route = readFileSync(new URL('../app/api/public/subcontractor-application/route.js', import.meta.url), 'utf8');
  assert.match(route, /existing\.status !== 'invited'/);
});
