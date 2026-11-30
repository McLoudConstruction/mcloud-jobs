import test from 'node:test';
import assert from 'node:assert/strict';
import { withLineIds, linesForSave, appendLines, freshLines } from '../lib/scopeItems.js';
import * as terms from '../lib/paymentTerms.js';
import * as model from '../lib/estimateModel.js';
import { checkReadiness } from '../lib/readiness.js';
import { companyProfile, letterheadContact, legalLine, warrantyText } from '../lib/companyProfile.js';
import { initials, avatarModel } from '../lib/staffAvatar.js';
import { planKit, planDuplicate, duplicateBlocker, suggestCategory } from '../lib/kits.js';

let n = 0;
const makeId = () => `id-${++n}`;

test('office phone reaches the letterhead', () => {
  const profile = companyProfile({ company_phone: ' (816) 555-0100 ', company_website: 'https://mcloudconstruction.com/' });
  assert.deepEqual(letterheadContact(profile), ['(816) 555-0100', 'mcloudconstruction.com', 'info@mcloudconstruction.com']);
  assert.equal(legalLine(profile), 'McLoud Contracting, LLC · Doing business as McLoud Construction');
  assert.deepEqual(letterheadContact(companyProfile({})), ['mcloudconstruction.com', 'info@mcloudconstruction.com']);
  assert.match(warrantyText(24), /2 years/);
  assert.match(warrantyText(18), /18 months/);
});

test('staff photo falls back to initials', () => {
  assert.equal(initials('Sam Q Builder'), 'SB');
  assert.equal(initials('', 'sam@x.com'), 'S');
  assert.equal(avatarModel({ name: 'Sam Builder', photoUrl: 'u' }).type, 'photo');
  assert.equal(avatarModel({ name: 'Sam Builder', photoUrl: 'u', failed: true }).text, 'SB');
  assert.equal(avatarModel({ name: 'Sam Builder' }).type, 'initials');
});

test('scope line ids are backfilled, kept and de-duplicated', () => {
  const first = withLineIds([{ text: 'A' }, 'B', { id: 'keep', text: 'C', note: '' }], makeId);
  assert.ok(first.every(l => l.id));
  assert.equal(first[2].id, 'keep');
  assert.equal('note' in first[2], false);
  const reordered = withLineIds([first[2], first[0]], makeId);
  assert.deepEqual(reordered.map(l => l.id), ['keep', first[0].id]);
  const dup = withLineIds([{ id: 'x', text: '1' }, { id: 'x', text: '2' }], makeId);
  assert.notEqual(dup[0].id, dup[1].id);
  assert.equal(linesForSave([{ text: '  ' }, { text: 'ok', amount: '$1,250.50' }], makeId)[0].amount, 1250.5);
  assert.equal(appendLines([{ id: 'a', text: 'A' }, { text: '' }], ['B'], makeId).length, 2);
  assert.notEqual(freshLines([{ id: 'a', text: 'A' }], makeId)[0].id, 'a');
});

test('payment terms: estimate overrides company, company overrides standard', () => {
  const settings = { default_payment_terms_commercial: { kind: 'net_days', net_days: 15 } };
  assert.equal(terms.effectiveTerms({ project_type: 'commercial' }, {}).terms.net_days, 30);
  assert.equal(terms.effectiveTerms({ project_type: 'commercial' }, settings).terms.net_days, 15);
  const own = terms.effectiveTerms({ project_type: 'commercial', payment_terms: { kind: 'deposit_percent', deposit_percent: 25 } }, settings);
  assert.equal(own.source, 'estimate');
  assert.equal(own.terms.deposit_percent, 25);
  assert.equal(terms.effectiveTerms({ project_type: 'residential', payment_terms: {} }, settings).terms.deposit_percent, 50);
});

test('deposit comes from the percent or the typed amount, never above the total', () => {
  assert.equal(terms.depositAmount({ kind: 'deposit_percent', deposit_percent: 50 }, 22000), 11000);
  assert.equal(terms.depositAmount({ kind: 'deposit_percent', deposit_percent: 50, deposit_amount: 500 }, 22000), 500);
  assert.equal(terms.depositAmount({ kind: 'deposit_percent', deposit_amount: 900 }, 500), 500);
  assert.equal(terms.depositAmount({ kind: 'net_days', net_days: 30 }, 22000), 0);
  assert.equal(terms.depositAmount({ kind: 'progress', schedule: [{ label: 'Deposit due at approval', percent: 50 }, { label: 'End', percent: 50 }] }, 1000), 500);
  assert.equal(terms.depositAmount({ kind: 'progress', schedule: [{ label: 'At rough in', percent: 100 }] }, 1000), 0);
});

test('schedules add up to the total', () => {
  const t = { kind: 'progress', schedule: [{ label: 'Deposit', percent: 33.33 }, { label: 'Mid', percent: 33.33 }, { label: 'End', percent: 33.34 }] };
  const rows = terms.paymentSchedule(t, 10000.01);
  assert.equal(Math.round(rows.reduce((a, r) => a + r.amount, 0) * 100) / 100, 10000.01);
  assert.deepEqual(terms.paymentSchedule({ kind: 'net_days', net_days: 30 }, 100).map(r => r.label), ['Payment due within 30 days of invoice']);
  assert.deepEqual(terms.toMilestones({ kind: 'deposit_percent', deposit_percent: 50 }, 22000).map(m => m.amount), ['$11,000', '$11,000']);
  assert.deepEqual(terms.toMilestones({ kind: 'deposit_percent', deposit_percent: 40 }, 0).map(m => m.amount), ['40%', '60%']);
});

test('standard deposit and validity sentences follow the estimate, signed ones stay', () => {
  const stored = [{ text: terms.LEGACY_DEPOSIT_SENTENCE }, { text: terms.LEGACY_VALID_SENTENCE }, { text: 'Permit fees are not included.' }];
  const t = { kind: 'net_days', net_days: 30 };
  const open = terms.customerTerms({ stored, terms: t, validDays: 45, total: 100 });
  assert.match(open[0].text, /within 30 days/);
  assert.match(open[1].text, /45 days/);
  assert.deepEqual(terms.customerTerms({ stored, terms: t, validDays: 45, total: 100, signed: true }), stored);
  const custom = [{ text: 'My own wording' }];
  assert.deepEqual(terms.customerTerms({ stored: custom, terms: t, total: 100 }), custom);
  assert.deepEqual(terms.splitAssumptions(open).exclusions, ['Permit fees are not included.']);
});

const gc = { id: 'gc', label: 'General conditions', price: 2750, is_general_conditions: true, sort_order: 9 };
const baths = [
  { id: 'p', label: 'Primary', price: 19850, sort_order: 0 },
  { id: 'h', label: 'Hall', price: 12450, sort_order: 1 },
  { id: 'b', label: 'Basement', price: 6950, sort_order: 2 },
];

test('general conditions are charged once, only when something is selected', () => {
  const input = { job: { estimate_mode: 'single' }, groups: [...baths, gc], contractPrice: 0 };
  assert.equal(model.computeTotals({ ...input, optionIds: [] }).total, 0);
  assert.equal(model.computeTotals({ ...input, optionIds: ['b'] }).total, 9700);
  const all = model.computeTotals({ ...input, optionIds: ['p', 'h', 'b', 'gc'] });
  assert.equal(all.total, 42000);
  assert.equal(all.generalConditions, 2750);
});

test('commercial total is base plus selected, plus general conditions when present', () => {
  const groups = [{ id: 'a', price: 4850 }, { id: 'b', price: 3250 }, { id: 'c', price: 1850 }];
  const job = { project_type: 'commercial', estimate_mode: 'single' };
  assert.equal(model.computeTotals({ job, groups, contractPrice: 12400, optionIds: ['a', 'b', 'c'] }).total, 22350);
  assert.equal(model.computeTotals({ job, groups: [...groups, gc], contractPrice: 12400, optionIds: [] }).total, 15150);
  assert.equal(model.estimateType({ job, groups, contractPrice: 12400 }), 'commercial');
});

test('choices price only the picked one, with general conditions once', () => {
  const job = { estimate_mode: 'multi', recommended_scope_option_id: 'A' };
  const choices = [{ id: 'A', price: 18500, duration_days: 15 }, { id: 'B', price: 12750 }];
  assert.equal(model.initialSelection({ job, choices }).choiceId, 'A');
  assert.equal(model.computeTotals({ job, choices, groups: [gc], choiceId: null }).total, 0);
  assert.equal(model.computeTotals({ job, choices, groups: [gc], choiceId: 'B' }).total, 15500);
  const sum = model.estimateSummary({ job: { ...job, project_type: 'residential' }, choices, groups: [], choiceId: 'A', settings: {} });
  assert.equal(sum.deposit, 9250);
  assert.equal(sum.durationDays, 15);
  assert.equal(model.estimateType({ job, choices }), 'choices');
});

test('submitted estimates keep their base price', () => {
  const job = { estimate_mode: 'single', estimate_groups_submitted_at: 'x', estimate_base_price: 100 };
  assert.equal(model.computeTotals({ job, groups: [{ id: 'a', price: 5 }], contractPrice: 105, optionIds: ['a'] }).total, 105);
});

test('names, dates and titles', () => {
  assert.equal(model.choiceTitle('Option A'), 'Choice A');
  assert.equal(model.choiceTitle('Option A', { signed: true }), 'Option A');
  assert.equal(model.choiceTitle('Optional extras'), 'Optional extras');
  assert.deepEqual(model.choiceParts('Option B: Full replacement'), { tag: 'Choice B', name: 'Full replacement' });
  assert.equal(model.projectTitle({ job_type: 'Kitchen remodel' }), 'Kitchen remodel');
  assert.equal(model.projectTitle({ project_type: 'commercial', property_name: 'Oak Plaza', job_type: 'Retail' }), 'Oak Plaza: Retail');
  assert.equal(model.validUntil({ proposal_sent_at: '2026-11-29T05:30:00Z' }, { default_estimate_valid_days: 30 }), '2026-12-28');
  assert.equal(model.validUntil({ estimate_valid_until: '2027-01-01' }, {}), '2027-01-01');
  assert.equal(model.longDate('2026-11-29'), 'November 29, 2026');
  assert.equal(model.fillTokens('{client_first_name}, {project_title} at {address}', { client_first_name: 'Pat', customer_name: 'Pat Lee', job_type: 'Bath', project_address: '1 A St' }), 'Pat, Bath at 1 A St');
  assert.equal(model.fillTokens('{client_first_name}', { customer_name: 'Pat Lee' }), 'Pat Lee');
});

const readyJob = { customer_name: 'Pat', project_address: '1 A', scope_items: [{ text: 'x' }], project_type: 'residential' };
const keys = list => list.map(i => i.key);

test('readiness stays quiet when defaults are in place', () => {
  const r = checkReadiness({ job: readyJob, contractPrice: 100, settings: { company_phone: '1', company_email: 'a' } });
  assert.equal(r.ready, true);
  assert.deepEqual(r.block, []);
  assert.ok(keys(r.mention).includes('photos'));
});

test('readiness blocks what is truly missing', () => {
  assert.deepEqual(keys(checkReadiness({ job: {}, settings: {} }).block), ['customer', 'address', 'scope', 'price']);
  const choices = [{ id: 'A', label: 'A', price: 5, scope_items: [{ text: 'x' }] }];
  const multi = checkReadiness({ job: { ...readyJob, estimate_mode: 'multi' }, choices, settings: {} });
  assert.deepEqual(keys(multi.block), ['recommended', 'recommendation']);
  const opts = checkReadiness({ job: readyJob, contractPrice: 10, groups: [{ id: 'a', label: 'a', price: 5 }], settings: {} });
  assert.deepEqual(keys(opts.block), ['general_conditions']);
});

const bathKit = {
  choice_pack: [{ label: 'Choice A', recommended: true, scope_items: [{ text: 'Shower' }] }, { label: 'Choice B', scope_items: [{ text: 'Refresh' }] }],
  recommendation_snippet: '{client_first_name}, go with A.', timeline: [{ label: 'Week 1', duration_days: 5 }],
  payment_terms: { kind: 'deposit_percent', deposit_percent: 40 },
};
const emptyJob = { estimate_mode: 'single', scope_items: [], additional_terms: [], estimate_timeline: [], payment_terms: {}, client_first_name: 'Pat', customer_name: 'Pat Lee' };

test('applying a kit fills an empty estimate', () => {
  const plan = planKit({ kit: bathKit, items: [], current: { job: emptyJob }, makeId });
  assert.equal(plan.newChoices.length, 2);
  assert.equal(plan.jobPatch.estimate_mode, 'multi');
  assert.equal(plan.recommendIndex, 0);
  assert.equal(plan.jobPatch.recommendation_note, 'Pat, go with A.');
  assert.equal(plan.jobPatch.payment_terms.deposit_percent, 40);
  assert.ok(plan.newChoices[0].scope_items[0].id);
});

test('applying a kit never overwrites typed work', () => {
  const job = { ...emptyJob, scope_items: [{ id: '1', text: 'Mine' }], payment_terms: { kind: 'net_days', net_days: 10 }, estimate_timeline: [{ label: 'x' }] };
  const plan = planKit({ kit: bathKit, items: [{ text: 'Mine' }, { text: 'Kit line' }], current: { job }, makeId });
  assert.deepEqual(plan.jobPatch.scope_items.map(l => l.text), ['Mine', 'Kit line']);
  assert.equal(plan.newChoices.length, 0);
  assert.equal(plan.skipped.length, 1);
  assert.equal('payment_terms' in plan.jobPatch, false);
  assert.equal('estimate_timeline' in plan.jobPatch, false);
});

test('an options kit adds general conditions once', () => {
  const kit = { option_pack: [{ label: 'Hall bath', scope_items: [{ text: 'x' }] }], general_conditions: { label: 'General conditions', scope_items: [{ text: 'Dumpster' }] } };
  const first = planKit({ kit, items: [], current: { job: emptyJob }, makeId });
  assert.deepEqual(first.newGroups.map(g => !!g.is_general_conditions), [false, true]);
  const again = planKit({ kit, items: [], current: { job: emptyJob, groups: first.newGroups }, makeId });
  assert.equal(again.newGroups.length, 0);
});

test('duplicating copies the estimate, not the customer', () => {
  const source = {
    job: { customer_name: 'Old Person', project_address: 'old', scope_items: [{ id: 'l1', text: 'a' }, { id: 'l2', text: '[Opt] b' }],
      estimate_groups_submitted_at: 'x', estimate_base_scope_items: [{ id: 'l1', text: 'a' }], estimate_base_price: 50,
      recommendation_note: 'Old, pick A.', estimate_mode: 'single', additional_terms: [{ text: 't' }], estimate_valid_until: '2020-01-01', contract_signatures: { owner: {} } },
    groups: [{ id: 'g', label: 'Opt', price: 5, included: true, scope_items: [{ id: 'l2', text: 'b' }] }],
    costLines: [{ description: 'tile', unit_price: 1, group_id: 'g' }, { description: 'copied', merged_from_group_id: 'g' }],
    actions: [], groupActions: [{ description: 'd', group_id: 'g' }], contractPrice: 55,
  };
  const plan = planDuplicate({ source, target: { job: { customer_name: 'New Person' } }, makeId });
  assert.equal('customer_name' in plan.jobPatch, false);
  assert.equal('estimate_valid_until' in plan.jobPatch, false);
  assert.equal(plan.jobPatch.recommendation_note, 'New, pick A.');
  assert.deepEqual(plan.jobPatch.scope_items.map(l => l.id), ['l1']);
  assert.equal(plan.groups[0].scope_items[0].id, 'l2');
  assert.equal(plan.groups[0].included, false);
  assert.equal(plan.costLines.length, 1);
  assert.equal(plan.contractPrice, 50);
});

test('a job with work on it cannot be overwritten', () => {
  assert.equal(duplicateBlocker({ job: emptyJob }), null);
  assert.match(duplicateBlocker({ job: { ...emptyJob, scope_items: [{ text: 'x' }] } }), /already has scope/);
  assert.match(duplicateBlocker({ job: { ...emptyJob, estimate_groups_submitted_at: 'x' } }), /submitted/);
});

test('kit suggestion follows the job type', () => {
  assert.equal(suggestCategory({ job_type: 'Kitchen remodel' }), 'kitchen');
  assert.equal(suggestCategory({ job_type: 'Aging in place bath' }), 'aging_in_place_bath');
  assert.equal(suggestCategory({ job_type: 'Bathroom remodel' }), 'bath');
  assert.equal(suggestCategory({ project_type: 'commercial', job_type: 'Healthcare' }), 'commercial_ti');
});

import { nextProjectNumber } from '../lib/projectNumber.js';
import { invoiceDrafts } from '../lib/paymentTerms.js';

test('project numbers start at MC-2026-0100 and continue from earlier formats', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  assert.equal(nextProjectNumber([], 'residential', now), 'MC-2026-0100');
  assert.equal(nextProjectNumber(['MC26014C', 'MC25900R', 'junk'], 'commercial', now), 'MC-2026-0100');
  assert.equal(nextProjectNumber(['MC-2026-0100', 'MC26104R'], 'residential', now), 'MC-2026-0105');
  assert.equal(nextProjectNumber(['MC-2026-0107'], 'residential', new Date('2027-01-02T12:00:00Z')), 'MC-2027-0100');
});

test('approval invoices follow the payment terms', () => {
  const half = invoiceDrafts({ kind: 'deposit_percent', deposit_percent: 50 }, 100.11);
  assert.deepEqual(half.map(d => d.description), ['Invoice 1: Deposit', 'Invoice 2: Balance due at completion']);
  assert.equal(half[0].amount + half[1].amount, 100.11);
  assert.equal(invoiceDrafts({ kind: 'net_days', net_days: 30 }, 500).length, 1);
});
