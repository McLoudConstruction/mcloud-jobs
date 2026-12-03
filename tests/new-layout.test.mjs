import { partyAddress } from '../lib/partyAddress.js';
import { EMPTY_JOB, stepProblem, jobPayload, sameAddress, billingFrom } from '../lib/newJob.js';
import { roomMeasures, suggestQty, pendingLines, scopeAdditions, pickedCost, newRoom } from '../lib/walkthrough.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLACES, locate, placesFor, jobIdFromPath } from '../lib/layoutNav.js';
import { AREAS, areaFor, itemsFor, isHome, notYet } from '../lib/jobRail.js';
import { JOB_DESTINATIONS, STAGE_LANDING } from '../lib/links.js';
import { nextSteps, nextUp, needsYou } from '../lib/nextUp.js';
import { buildRows, viewOf, filterRows, sortRows, viewCounts, leadRows } from '../lib/jobBoard.js';
import { searchCommands } from '../lib/commands.js';
import { buildTimeline, filterTimeline } from '../lib/jobTimeline.js';
import { canAccessPath } from '../lib/permissions.js';

test('every page link in the new menu exists', () => {
  for (const place of PLACES) for (const { href } of place.pages) assert.ok(statSync(join('app', href, 'page.js')).isFile(), href);
});

test('every main destination has a home in the menu', () => {
  const hrefs = ['/dashboard', '/customers', '/properties', '/companies', '/sales/routes', '/deferred-scope', '/jobs', '/jobs/leads', '/invoices', '/reviews',
    '/estimating/assemblies', '/estimating/price-book', '/jobs/calendar', '/subcontractors', '/subcontractors/work-orders', '/subcontractors/rfps',
    '/messages', '/notifications', '/financials', '/financials/payable', '/financials/receivable', '/settings', '/settings/account'];
  for (const href of hrefs) assert.ok(locate(href), href);
});

test('the longest address decides the place', () => {
  assert.equal(locate('/jobs/calendar/board').place.key, 'calendar');
  assert.equal(locate('/jobs/abc').place.key, 'jobs');
  assert.equal(locate('/estimating/price-book').place.key, 'library');
  assert.equal(locate('/settings/account').page.label, 'My profile');
  assert.equal(jobIdFromPath('/jobs/calendar'), null);
  assert.equal(jobIdFromPath('/jobs/3f2b8c1a-1111-2222-3333-444455556666/walkthrough'), '3f2b8c1a-1111-2222-3333-444455556666');
});

test('menu only shows what the role may open', () => {
  const keys = role => placesFor(href => canAccessPath(role, href)).map(p => p.key);
  assert.deepEqual(keys('owner'), PLACES.map(p => p.key));
  assert.ok(!keys('project_manager').includes('money') || canAccessPath('project_manager', '/financials') || canAccessPath('project_manager', '/invoices'));
  for (const place of placesFor(href => canAccessPath('estimator', href))) {
    for (const page of place.pages) assert.ok(canAccessPath('estimator', page.href));
  }
});

test('every job destination lives in one area of the new job page', () => {
  for (const [key, d] of Object.entries(JOB_DESTINATIONS)) {
    if (isHome(d.tab, d.section)) continue;
    const area = areaFor(d.tab, d.section);
    assert.ok(area.items.some(i => i.tab === d.tab && (!i.section || i.section === d.section)), key);
  }
  for (const d of Object.values(STAGE_LANDING)) assert.ok(areaFor(d.tab, d.section));
  const all = AREAS.flatMap(a => a.items.map(i => `${i.tab}/${i.section || ''}`));
  assert.equal(new Set(all).size, all.length);
});

test('pay apps are for commercial jobs only', () => {
  const money = AREAS.find(a => a.key === 'money');
  assert.ok(!itemsFor(money, { project_type: 'residential' }).some(i => i.section === 'pay_apps'));
  assert.ok(itemsFor(money, { project_type: 'commercial' }).some(i => i.section === 'pay_apps'));
  assert.ok(notYet('punch', { stage: 'new' }));
  assert.equal(notYet('punch', { stage: 'active' }), '');
});

const today = '2026-12-10';
const job = extra => ({ id: 'j', stage: 'new', customer_name: 'Jane', created_at: '2026-12-01', scope_items: [], ...extra });
const key = (j, facts) => nextUp(j, facts, today)?.key;

test('next step follows the job along', () => {
  assert.equal(key(job(), {}), 'book');
  assert.equal(key(job(), { walkOn: today }), 'walk');
  assert.equal(key(job({ stage: 'inspected' }), {}), 'estimate');
  assert.equal(key(job({ stage: 'inspected' }), { price: 100 }), 'send');
  const sent = job({ stage: 'proposal_delivered', proposal_sent_at: '2026-12-09T10:00:00Z' });
  assert.equal(key(sent, { price: 100 }), 'waiting');
  assert.equal(key({ ...sent, proposal_sent_at: '2026-12-01' }, {}), 'checkin');
  assert.equal(key({ ...sent, proposal_sent_at: '2026-12-01' }, { autoFollowUps: true }), 'waiting');
  assert.equal(key(sent, { validThrough: '2026-12-09' }), 'expired');
  assert.equal(key(sent, { approved: true }), 'contract');
  assert.equal(key(job({ stage: 'approved' }), {}), 'contract');
  assert.equal(key(job({ stage: 'approved', contract_sent_at: 'x', contract_finalized_at: 'x' }), { depositUnsent: true }), 'deposit');
  assert.equal(key(job({ stage: 'completed', contract_finalized_at: 'x' }), { punchOpen: 2 }), 'punch');
  assert.equal(key(job({ stage: 'completed', contract_finalized_at: 'x' }), {}), 'final');
  assert.equal(key(job({ stage: 'paid', contract_finalized_at: 'x', completed_at: '2026-12-01' }), {}), 'review');
  assert.equal(key(job({ stage: 'paid', contract_finalized_at: 'x', completed_at: '2026-01-01' }), {}), undefined);
  assert.deepEqual(nextSteps(job({ stage: 'lost' }), {}, today), []);
});

test('questions come first, holds quiet everything until their date', () => {
  assert.equal(key(job({ stage: 'inspected' }), { price: 5, questions: 1 }), 'question');
  const held = nextSteps(job(), { hold: { reason: 'Money', follow_up_on: '2027-01-01' }, questions: 2 }, today);
  assert.equal(held.length, 1);
  assert.equal(held[0].needsYou, false);
  assert.equal(key(job(), { hold: { reason: 'Money', follow_up_on: today } }), 'hold');
});

test('a step put off shows the next one until its day', () => {
  const j = job({ stage: 'inspected' });
  const facts = { price: 5, questions: 1 };
  const off = [{ job_id: 'j', rule_key: 'question', until: '2026-12-11' }];
  assert.equal(nextUp(j, facts, today, off).key, 'send');
  assert.equal(nextUp(j, facts, '2026-12-11', off).key, 'question');
});

test('every next step points somewhere real', () => {
  const jobs = [job(), job({ stage: 'inspected' }), job({ stage: 'approved' }), job({ stage: 'scheduled' }), job({ stage: 'active', ready_to_invoice: true }), job({ stage: 'completed' })];
  const facts = { questions: 1, price: 1, depositUnsent: true, picksOverdue: 1, changeOrdersUnsent: 1, invoicesOverdue: 1, punchOpen: 1 };
  for (const j of jobs) for (const s of nextSteps(j, facts, today)) {
    assert.ok(s.action.dest === 'walkthrough' || JOB_DESTINATIONS[s.action.dest], s.action.dest);
    assert.ok(!/[–—]/.test(s.sentence + s.why + s.action.label));
  }
});

test('one list with views and needs action first', () => {
  const raw = {
    settings: {},
    jobs: [job({ id: 'a' }), job({ id: 'b', stage: 'proposal_delivered', proposal_sent_at: '2026-12-09' }), job({ id: 'c', stage: 'completed', contract_finalized_at: 'x', invoice_status: 'paid' }), job({ id: 'd', stage: 'lost' })],
    financials: [{ job_id: 'b', contract_price: 500 }],
    questions: [{ job_id: 'b', sender: 'customer' }],
  };
  const rows = buildRows(raw, { today });
  assert.deepEqual(rows.map(r => r.view), ['leads', 'waiting', 'completed', 'lost']);
  // Leads are not projects.
  assert.deepEqual(filterRows(rows, 'all').map(r => r.id), ['b', 'c']);
  assert.deepEqual(filterRows(rows, 'leads').map(r => r.id), ['a']);
  assert.equal(sortRows(filterRows(rows, 'all'))[0].id, 'b');
  assert.equal(needsYou(rows)[0].id, 'b');
  assert.equal(viewCounts(rows).all, 2);
  assert.equal(viewOf(job(), { walkOn: today }), 'walkthroughs');
  assert.equal(viewOf(job({ scheduled_start_date: today })), 'approved');
  assert.equal(viewOf(job({ stage: 'inspected' })), 'estimating');
  assert.equal(leadRows([{ stage: 'contacted' }, { stage: 'contacted', job_id: 'a' }, { stage: 'lost' }]).length, 1);
});

test('command search finds jobs and does verbs', () => {
  const data = { jobs: [{ id: 'abc', customer_name: 'Jane Example', project_number: 'MC1' }], items: [{ id: 1, name: 'Linear drain', unit_cost: 180 }] };
  const first = searchCommands('send estimate jane', data)[0];
  assert.equal(first.title, 'Do');
  assert.equal(first.results[0].href, '/jobs/abc?tab=Sell&section=scope');
  assert.equal(searchCommands('jane', data)[0].title, 'Projects');
  assert.ok(searchCommands('drain', data).some(g => g.title === 'Price book'));
  assert.ok(searchCommands('', data)[0].results.some(r => r.href === '/jobs/new'));
  assert.ok(!searchCommands('drain', { ...data, canOpen: () => false }).some(g => g.title === 'Price book'));
});

test('timeline is newest first and filterable', () => {
  const items = buildTimeline({
    job: { created_at: '2026-12-01T00:00:00Z', proposal_sent_at: '2026-12-02T00:00:00Z' },
    questions: [{ sender: 'customer', message: 'Hi', created_at: '2026-12-03T00:00:00Z' }],
    opens: [{ session_key: 's', created_at: '2026-12-02T01:00:00Z' }, { session_key: 's', created_at: '2026-12-02T02:00:00Z' }],
    invoices: [{ amount: 10, paid_at: '2026-12-04T00:00:00Z' }],
  });
  assert.equal(items[0].kind, 'money');
  assert.equal(filterTimeline(items, 'client').length, 2);
  assert.equal(filterTimeline(items, 'sent').length, 1);
});

test('new job: each step asks only for what it needs', () => {
  const form = { ...EMPTY_JOB };
  assert.match(stepProblem(0, form), /name/);
  const who = { ...form, first_name: 'Jane', last_name: 'Doe' };
  assert.match(stepProblem(0, who), /phone number or an email/);
  assert.match(stepProblem(0, { ...who, customer_phone: '555' }), /street/);
  assert.equal(stepProblem(0, { ...who, customer_phone: '555', project_street: '12 Oak St' }), '');
  assert.match(stepProblem(0, { ...who, customer_email: 'nope' }), /email address/);
  assert.match(stepProblem(0, { ...who, project_type: 'commercial', customer_phone: '555' }), /company/);
  assert.equal(stepProblem(1, form), '');
  assert.equal(stepProblem(2, form), '');
  assert.match(stepProblem(2, { ...form, walkTime: '09:00' }), /date/);
});

test('new job: payload leaves blanks out and names the customer', () => {
  const row = jobPayload({ ...EMPTY_JOB, project_street: ' 12 Oak St ', first_name: 'Jane', last_name: 'Doe', customer_email: 'j@x.com' }, { projectNumber: 'MC-2026-0001' });
  assert.equal(row.customer_name, 'Jane Doe');
  assert.equal(row.project_street, '12 Oak St');
  assert.equal(row.stage, 'new');
  assert.ok(!('project_city' in row) && !('contact_id' in row) && !('property_name' in row));
  const commercial = jobPayload({ ...EMPTY_JOB, project_type: 'commercial', company: 'Acme', first_name: 'A', last_name: 'B' }, { contactId: 'c1' });
  assert.equal(commercial.customer_name, 'Acme');
  assert.equal(commercial.contact_id, 'c1');
  assert.equal(sameAddress([{ project_street: '12 Oak St.' }], { project_street: '12 oak st' }).length, 1);
  assert.equal(sameAddress([{ project_street: '120 Oak St' }], { project_street: '12 Oak St' }).length, 0);
});

test('walkthrough: sizes suggest quantities', () => {
  const room = { length: '10', width: '8', height: '8' };
  assert.deepEqual(roomMeasures(room), { floor: 80, walls: 288, perimeter: 36 });
  assert.equal(suggestQty({ unit: 'sq ft', name: 'Floor tile' }, room).qty, 80);
  assert.equal(suggestQty({ unit: 'SF', name: 'Wall paint' }, room).qty, 288);
  assert.equal(suggestQty({ unit: 'LF', name: 'Baseboard' }, room).qty, 36);
  assert.equal(suggestQty({ unit: 'ea', name: 'Toilet' }, room).qty, 1);
  assert.equal(suggestQty({ unit: 'sf', name: 'Floor tile' }, {}).qty, 1);
});

test('walkthrough: items are added once, and only the extra after that', () => {
  const book = [{ id: 'a', name: 'Toilet', cost_type: 'material', unit_cost: 100 }];
  const draft = { rooms: [{ id: '1', name: 'Bathroom', picks: { a: '1' } }, { id: '2', name: 'Bathroom 2', picks: { a: '1', gone: '2' } }], applied: {} };
  const first = pendingLines(draft, book);
  assert.equal(first.lines[0].quantity, 2);
  assert.deepEqual(first.missing, ['gone']);
  assert.equal(pendingLines({ ...draft, applied: first.applied }, book).lines.length, 0);
  draft.rooms[0].picks.a = '3';
  assert.equal(pendingLines({ ...draft, applied: first.applied }, book).lines[0].quantity, 2);
  assert.equal(pickedCost(draft, book), 400);
  assert.equal(newRoom('x', 'Bathroom', draft.rooms).name, 'Bathroom 3');
});

test('walkthrough: room notes become scope lines once', () => {
  const draft = { rooms: [{ name: 'Kitchen', note: 'Remove cabinets\n\nNew floor', picks: {} }] };
  const added = scopeAdditions(draft, [{ text: 'kitchen: new floor' }]);
  assert.deepEqual(added, [{ text: 'Kitchen: Remove cabinets' }]);
});

test('new job: billing details follow the chosen contact', () => {
  const home = { billing_email: 'b@x.com', address_street: '1 Elm', contact_type: 'Residential - Homeowner' };
  assert.deepEqual(billingFrom(home, 'residential'), { billing_email: 'b@x.com', billing_street: '1 Elm', billing_address: '1 Elm' });
  assert.deepEqual(billingFrom({ address_street: '9 Office Park', contact_type: 'Commercial' }, 'residential'), {});
  assert.equal(billingFrom({ billing_street: '9 Office Park', contact_type: 'Commercial' }, 'commercial').billing_street, '9 Office Park');
});

test('contract party address: billing, then parts, then the jobsite for homeowners only', () => {
  const job = { project_type: 'residential', project_address: '5 Oak, Raytown, MO 64133' };
  assert.equal(partyAddress(job), '5 Oak, Raytown, MO 64133');
  assert.equal(partyAddress({ ...job, billing_street: '1 Elm', billing_city: 'Kansas City', billing_state: 'MO', billing_zip: '64111' }), '1 Elm, Kansas City, MO 64111');
  assert.equal(partyAddress({ ...job, billing_address: 'PO Box 2' }), 'PO Box 2');
  assert.equal(partyAddress({ ...job, project_type: 'commercial' }), '');
});
