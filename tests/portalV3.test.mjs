import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { customerStage } from '../lib/portalStatus.js';
import { relativeDay, countdown, daysBetween } from '../lib/portalRelative.js';
import { dayCount, workDaysThrough, plannedDays, nowHeadline, firstSentence } from '../lib/portalNow.js';
import { pickNeed } from '../lib/portalNeeds.js';

const today = '2026-12-02'; // a Wednesday
const base = { job_id: 'j1', stage: 'active', contract_signed: true, start_date: '2026-11-30' };

test('customer stage labels never show internal stages', () => {
  for (const stage of ['new', 'inspected', 'lost']) assert.equal(customerStage({ stage }, today), null);
  assert.equal(customerStage({ stage: 'approved', contract_signed: false }, today), 'Contract next');
  assert.equal(customerStage({ stage: 'scheduled', contract_signed: true, start_date: '2026-12-09' }, today), 'Starts next week');
  assert.equal(customerStage({ stage: 'active' }, today), 'Underway');
  const all = ['proposal_delivered', 'approved', 'scheduled', 'active', 'completed', 'invoiced', 'paid'].map(stage => customerStage({ stage, contract_signed: true }, today)).join('|');
  assert.doesNotMatch(all, /Closed Lost|proposal_delivered|inspected/);
});

test('relative days read plainly', () => {
  assert.equal(relativeDay('2026-12-02', today), 'Today');
  assert.equal(relativeDay('2026-12-03', today), 'Tomorrow');
  assert.equal(relativeDay('2026-12-05', today), 'In 3 days');
  assert.equal(relativeDay('2026-12-10', today), 'Next week');
  assert.equal(relativeDay('2026-12-23', today), 'In about 3 weeks');
  assert.deepEqual(countdown('2026-12-04', today), { value: '2', unit: 'DAYS' });
  assert.deepEqual(countdown('2026-12-02', today), { value: 'TODAY', unit: '' });
  assert.equal(countdown('2026-12-01', today), null);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
});

test('day count needs a start date and a planned duration, and skips weekends', () => {
  assert.equal(workDaysThrough('2026-11-30', '2026-12-02'), 3);
  assert.equal(workDaysThrough('2026-11-27', '2026-12-01'), 3); // Fri, Mon, Tue
  assert.deepEqual(dayCount({ startDate: '2026-11-30', today, plannedDuration: 10 }), { day: 3, of: 10 });
  assert.deepEqual(dayCount({ startDate: '2026-11-30', today, phases: [{ duration_days: 4 }, { duration_days: 6 }] }), { day: 3, of: 10 });
  assert.equal(dayCount({ startDate: null, today, plannedDuration: 10 }), null);
  assert.equal(dayCount({ startDate: '2026-11-30', today }), null);
  assert.equal(dayCount({ startDate: '2026-12-09', today, plannedDuration: 10 }), null);
  assert.equal(plannedDays({ plannedDuration: 9.6 }), 10);
});

test('the headline never claims a schedule verdict', () => {
  const kinds = [
    nowHeadline({ job: base, today, latestUpdate: { work_completed: 'Waterproofing passed today. We start panels Thursday.' }, counter: { day: 3, of: 10 } }),
    nowHeadline({ job: base, today }),
    nowHeadline({ job: { ...base, stage: 'scheduled', start_date: '2026-12-07' }, today }),
    nowHeadline({ job: { ...base, stage: 'scheduled', start_date: '2026-12-28' }, today }),
    nowHeadline({ job: { ...base, stage: 'completed' }, today }),
  ];
  const text = kinds.map(k => `${k.kicker} ${k.headline}`).join(' ');
  assert.doesNotMatch(text, /on schedule|behind|ahead/i);
  assert.equal(kinds[0].headline, 'Waterproofing passed today.');
  assert.equal(kinds[0].kicker, 'Day 3 of about 10');
  assert.equal(kinds[2].headline, 'Day 1 is Monday.');
  assert.equal(kinds[3].headline, "You're on the calendar.");
});

test('an unsigned contract leads with signing', () => {
  const job = { ...base, stage: 'approved', contract_signed: false };
  assert.equal(nowHeadline({ job, today }).headline, 'Next: sign your contract.');
  const need = pickNeed({ job, today, signHref: '/jobs/j1/sign' });
  assert.equal(need.key, 'contract');
  assert.equal(need.href, '/jobs/j1/sign');
});

test('exactly one need, ranked: contract, required change, change, payment, selection, question', () => {
  const co = { id: 'c1', sent_at: 'x', amount: 500, description: 'Extra blocking', co_signatures: {} };
  const required = { ...co, id: 'c2', is_mandatory: true };
  const invoices = [{ status: 'sent', due_date: '2026-12-05' }];
  const selections = [{ name: 'Grab bar finish', decide_by: '2026-12-04' }];
  const questions = [{ sender: 'admin', message: 'Hi', customer_read_at: null }];
  const args = { job: base, today, changeOrders: [co, required], invoices, selections, questions, base: '/customerportal/abc' };
  assert.equal(pickNeed(args).key, 'change_order');
  assert.equal(pickNeed(args).mandatory, true);
  assert.equal(pickNeed({ ...args, changeOrders: [] }).key, 'payment');
  assert.equal(pickNeed({ ...args, changeOrders: [], invoices: [] }).key, 'selection');
  assert.equal(pickNeed({ ...args, changeOrders: [], invoices: [], selections: [] }).key, 'question');
  assert.equal(pickNeed({ ...args, changeOrders: [], invoices: [], selections: [], questions: [] }), null);
  assert.equal(pickNeed({ ...args, changeOrders: [{ ...co, approved_at: 'x' }, { ...co, declined_at: 'x' }], invoices: [], selections: [], questions: [] }), null);
});

test('first sentence makes a short headline', () => {
  assert.equal(firstSentence('Tile is set.  Grout tomorrow.'), 'Tile is set.');
  assert.equal(firstSentence(''), '');
  assert.ok(firstSentence('x'.repeat(200)).length <= 90);
});

test('migration 203: safe columns only, no margin or cost, staff excluded', () => {
  const sql = readFileSync(new URL('../database/migrations/supabase-migration-203-portal-v3-foundation.sql', import.meta.url), 'utf8');
  const fn = sql.slice(sql.indexOf('create or replace function customer_portal_jobs'));
  assert.doesNotMatch(fn, /margin|projected_cost|loss_reason|min_override|recommendation_note|review_suppressed/);
  assert.match(fn, /not coalesce\(is_admin\(\), false\)/);
  assert.match(fn, /has_job_portal_access\(j\.id\)/);
  assert.match(sql, /feature_portal_v3 boolean not null default false/);
});

import { moneySummary } from '../lib/portalMoney.js';
import { calculateFee } from '../lib/paymentFees.js';

test('money summary totals, hides unsent draws, counts approved changes only', () => {
  const job = { contract_price: 20000 };
  const invoices = [
    { id: 'a', description: 'Deposit', amount: 7000, status: 'paid' },
    { id: 'b', description: 'Rough-in', amount: 9000, status: 'sent' },
    { id: 'c', description: 'Final', amount: 4000, status: 'not_sent' },
  ];
  const changeOrders = [
    { id: '1', amount: 1500, sent_at: 'x', approved_at: 'y', co_signatures: {} },
    { id: '2', amount: 900, sent_at: 'x', co_signatures: {} },
    { id: '3', amount: 400, sent_at: 'x', declined_at: 'z', co_signatures: {} },
  ];
  const s = moneySummary({ job, invoices, changeOrders });
  assert.equal(s.contractTotal, 21500);
  assert.equal(s.paid, 7000);
  assert.equal(s.dueNow, 9000);
  assert.equal(s.percentPaid, 33);
  assert.equal(s.draws.length, 2);
  assert.equal(s.waitingChanges.length, 1);
});

test('money summary handles a single invoice and no data', () => {
  const s = moneySummary({ job: { contract_price: 1000, invoice_amount: 1000, invoice_status: 'sent' } });
  assert.equal(s.dueNow, 1000);
  assert.equal(s.draws[0].kind, 'single');
  assert.equal(moneySummary({ job: {} }).percentPaid, 0);
});

test('card fees are a line item and ACH is free', () => {
  assert.deepEqual(calculateFee(9521.09, 'card_online'), { fee: 284.67, total: 9805.76 });
  assert.equal(calculateFee(9521.09, 'ach').fee, 0);
});

import { buildStory, filterStory } from '../lib/portalStory.js';

test('story merges updates, photos, payments and changes newest first with a Stachys byline', () => {
  const updates = [
    { id: 'u1', update_date: '2026-12-01', sent_at: '2026-12-01T20:00:00Z', headline: 'Waterproofing passed today.', work_completed: 'Waterproofing passed today. Panels next.' },
    { id: 'u2', update_date: '2026-11-30', sent_at: '2026-11-30T20:00:00Z', work_completed: 'Demo is done. Hauled everything away.' },
  ];
  const photos = [{ id: 'p1', created_at: '2026-12-01T18:00:00Z' }, { id: 'p2', created_at: '2026-11-25T18:00:00Z' }];
  const invoices = [{ id: 'i1', status: 'paid', paid_at: '2026-12-01T22:00:00Z', amount: 7000, description: 'Deposit' }];
  const changeOrders = [{ id: 'c1', sent_at: '2026-11-29T12:00:00Z', approved_at: '2026-11-30T12:00:00Z', amount: 900, description: 'Extra blocking', is_mandatory: true }, { id: 'c2', amount: 5 }];
  const story = buildStory({ updates, photos, invoices, changeOrders, startDate: '2026-11-30' });
  assert.equal(story[0].kind, 'payment');
  assert.deepEqual(story.map(e => e.at), [...story.map(e => e.at)].sort().reverse());
  const u1 = story.find(e => e.id === 'u-u1');
  assert.equal(u1.title, 'Waterproofing passed today.');
  assert.equal(u1.photos.length, 1);          // that day's photo rides along
  assert.equal(u1.author, 'Stachys');
  assert.equal(u1.dayNumber, 2);
  assert.equal(story.find(e => e.id === 'u-u2').title, 'Demo is done.');
  assert.ok(story.find(e => e.id === 'p-2026-11-25'));   // a photo-only day stands alone
  assert.ok(!story.find(e => e.id === 'p-2026-12-01'));  // not duplicated
  assert.ok(!story.some(e => e.id === 'cs-c2'));         // unsent changes never appear
  assert.match(story.find(e => e.id === 'cs-c1').title, /^Required change sent/);
  assert.equal(filterStory(story, 'money').length, 1);
  assert.equal(filterStory(story, 'papers').length, 2);
  assert.equal(filterStory(story, 'all').length, story.length);
});

import { priceEffect, decideByLabel, selectionState, doneCount, priceChange } from '../lib/portalSelections.js';

test('selection price effects, deadline words, and counts', () => {
  assert.equal(priceEffect(0), 'Included');
  assert.equal(priceEffect(36), '+$36');
  assert.equal(priceEffect(-20), '-$20');
  assert.equal(priceEffect(84.5), '+$84.50');
  assert.equal(decideByLabel(null, '2026-12-01'), 'Whenever you are ready');
  assert.equal(decideByLabel('2026-12-01', '2026-12-01'), 'Decide today');
  assert.equal(decideByLabel('2026-12-02', '2026-12-01'), 'Decide by tomorrow');
  assert.equal(decideByLabel('2026-12-05', '2026-12-01'), 'Decide within 4 days');
  assert.equal(decideByLabel('2026-11-20', '2026-12-01'), 'Please decide when you can');
  const rows = [{ id: 'a', status: 'sent' }, { id: 'b', status: 'approved', selected_option_id: 'o2' }, { id: 'c', status: 'approved', selected_option_id: 'o3', ordered_at: 'x' }];
  assert.deepEqual(rows.map(selectionState), ['open', 'chosen', 'ordered']);
  assert.deepEqual(doneCount(rows), { done: 2, total: 3 });
  assert.equal(priceChange(rows, { b: [{ id: 'o2', price_delta: 36 }], c: [{ id: 'o3', price_delta: -6 }] }), 30);
});
test('selection need says when to decide, and not once chosen', () => {
  const job = { stage: 'underway', contract_signed: true, job_id: 'j' };
  const need = pickNeed({ job, today: '2026-12-01', selections: [{ name: 'Grab bar finish', decide_by: '2026-12-03' }], base: '/customerportal/abc' });
  assert.equal(need.key, 'selection');
  assert.equal(need.body, 'Decide within 2 days.');
  assert.equal(pickNeed({ job, today: '2026-12-01', selections: [{ name: 'x', chosen: true }], base: '' }), null);
});

import { planRows, buildIcs } from '../lib/portalPlan.js';
import { warrantyLine, isCovered, claimDescription } from '../lib/portalWarranty.js';

test('plan rows use plain words and never say on schedule or behind', () => {
  const phases = [
    { id: 'a', label: 'Demo', start_date: '2026-11-30', end_date: '2026-12-01', sort_order: 1 },
    { id: 'b', label: 'Framing', start_date: '2026-12-02', end_date: '2026-12-04', sort_order: 2 },
    { id: 'c', label: 'Tile', start_date: '2026-12-09', end_date: '2026-12-11', sort_order: 3 },
    { id: 'd', label: 'Trim', start_date: '2026-12-14', sort_order: 4 },
    { id: 'e', label: 'Unscheduled' },
  ];
  const rows = planRows(phases, '2026-12-02');
  assert.deepEqual(rows.map(r => r.state), ['done', 'now', 'next', 'later']);
  assert.equal(rows[0].when, 'Done');
  assert.equal(rows[1].when, 'Happening now');
  assert.equal(rows[2].when, 'Starts next week');
  assert.equal(rows[3].range, 'Dec 14');
  assert.ok(!JSON.stringify(rows).match(/behind|on schedule|\blate\b/i));
  const cal = buildIcs(phases, 'Bath');
  assert.match(cal, /DTSTART;VALUE=DATE:20261202/);
  assert.match(cal, /DTEND;VALUE=DATE:20261205/);   // all-day end is exclusive
  assert.equal((cal.match(/BEGIN:VEVENT/g) || []).length, 4);
});
test('warranty line is factual and issue claims carry how soon', () => {
  const w = { status: 'active', start_date: '2026-11-01', end_date: '2027-11-01' };
  assert.equal(warrantyLine(w, '2026-12-01'), 'Warranty · 11 months left');
  assert.equal(warrantyLine({ ...w, end_date: '2026-12-11' }, '2026-12-01'), 'Warranty · 10 days left');
  assert.equal(warrantyLine({ ...w, end_date: '2026-11-01' }, '2026-12-01'), 'Warranty ended. Still here if you need us.');
  assert.equal(warrantyLine(null, '2026-12-01'), 'Warranty starts when your project is finished.');
  assert.equal(isCovered(w, '2026-12-01'), true);
  assert.match(claimDescription('Sags a little', 'urgent'), /How soon: As soon as possible/);
});
test('a fix waiting on the customer is a need, after selections and before questions', () => {
  const job = { stage: 'complete', contract_signed: true, job_id: 'j' };
  const fixes = [{ title: 'Vanity drawer' }];
  const need = pickNeed({ job, today: '2026-12-01', fixes, questions: [{ sender: 'admin', message: 'hi' }], base: '/customerportal/abc' });
  assert.equal(need.key, 'confirm');
  assert.equal(need.title, 'Is the vanity drawer fixed?');
  assert.equal(need.href, '/customerportal/abc/warranty');
  assert.equal(pickNeed({ job, today: '2026-12-01', fixes, selections: [{ name: 'Faucet' }], base: '' }).key, 'selection');
});

import { buildThreads, unreadCount } from '../lib/portalMessages.js';
import { selectionReminderDue } from '../lib/selectionReminders.js';

test('messages group by what they are about, oldest first inside a thread', () => {
  const rows = [
    { id: '1', sender: 'customer', message: 'a', created_at: '2026-12-01T10:00:00Z' },
    { id: '2', sender: 'customer', message: 'b', created_at: '2026-12-01T11:00:00Z', context_kind: 'selection', context_id: 's1', context_label: 'Faucet' },
    { id: '3', sender: 'admin', message: 'c', created_at: '2026-12-01T12:00:00Z', context_kind: 'selection', context_id: 's1', context_label: 'Faucet' },
    { id: '4', sender: 'admin', message: 'd', created_at: '2026-12-01T09:00:00Z', customer_read_at: 'x' },
  ];
  const threads = buildThreads(rows);
  assert.deepEqual(threads.map(t => t.label), ['Faucet', 'General']);
  assert.deepEqual(threads[1].messages.map(m => m.id), ['4', '1']);
  assert.equal(unreadCount(threads), 1);
  assert.equal(threads[0].context.kind, 'selection');
});
test('selection reminders: 2 days before and the morning of, max 3, never twice a day', () => {
  const sel = { sent_at: 'x', decide_by: '2026-12-10', status: 'sent', reminders_sent: 0 };
  assert.equal(selectionReminderDue(sel, '2026-12-08'), true);
  assert.equal(selectionReminderDue(sel, '2026-12-10'), true);
  assert.equal(selectionReminderDue(sel, '2026-12-09'), false);
  assert.equal(selectionReminderDue({ ...sel, last_reminder_on: '2026-12-08' }, '2026-12-08'), false);
  assert.equal(selectionReminderDue({ ...sel, reminders_sent: 3 }, '2026-12-08'), false);
  assert.equal(selectionReminderDue({ ...sel, status: 'approved', selected_option_id: 'o' }, '2026-12-08'), false);
  assert.equal(selectionReminderDue({ ...sel, ordered_at: 'x' }, '2026-12-08'), false);
  assert.equal(selectionReminderDue({ ...sel, decide_by: null }, '2026-12-08'), false);
});

import { relyingParty, deviceName } from '../lib/webauthnServer.js';

test('passkey relying party only matches the real site or localhost', () => {
  process.env.NEXT_PUBLIC_SITE_URL = 'https://jobs.mcloudconstruction.com';
  const req = origin => ({ url: 'https://jobs.mcloudconstruction.com/api/x', headers: { get: k => (k === 'origin' ? origin : null) } });
  assert.deepEqual(relyingParty(req('https://jobs.mcloudconstruction.com')), { rpID: 'jobs.mcloudconstruction.com', origin: 'https://jobs.mcloudconstruction.com' });
  assert.equal(relyingParty(req('https://evil.example.com')), null);
  assert.equal(relyingParty(req('http://localhost:3000')).rpID, 'localhost');
  assert.equal(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 17)'), 'iPhone');
  assert.equal(deviceName('Mozilla/5.0 (Macintosh)'), 'Mac');
  assert.equal(deviceName(''), 'This device');
});
