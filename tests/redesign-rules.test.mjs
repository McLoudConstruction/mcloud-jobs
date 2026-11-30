import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../lib/redesign/pricing.js';
import * as Q from '../lib/redesign/quantities.js';
import * as F from '../lib/redesign/followups.js';
import * as S from '../lib/redesign/stages.js';

const mat = (cents, extra = {}) => ({ type: 'material', quantity: 1, unitCostCents: cents, ...extra });

test('material: tax goes into cost, margin on top', () => {
  const p = P.priceLine(mat(10000), { companyTaxPercent: 8.6 });
  assert.equal(p.costCents, 10860);
  assert.equal(p.sellCents, 14480);
});
test('labor, supervision and subs are not taxed', () => {
  const d = { companyTaxPercent: 8.6 };
  assert.equal(P.priceLine({ type: 'labor', quantity: 10, unitCostCents: 5000 }, d).costCents, 50000);
  assert.equal(P.priceLine({ type: 'supervision', quantity: 2.5, unitCostCents: 6000 }, d).costCents, 15000);
  const sub = P.priceLine({ type: 'subcontractor', flatCents: 90000, quantity: 7 }, d);
  assert.deepEqual([sub.costCents, sub.sellCents], [90000, 120000]);
});
test('margin precedence, and 0 counts as set', () => {
  assert.equal(P.resolveMargin({ line: 10, estimate: 20, priceBook: 30 }), 10);
  assert.equal(P.resolveMargin({ line: '', estimate: 20, priceBook: 30 }), 20);
  assert.equal(P.resolveMargin({ priceBook: 30, company: 25 }), 30);
  assert.equal(P.resolveMargin({}), 25);
  assert.equal(P.resolveMargin({ line: 0 }), 0);
  assert.throws(() => P.resolveMargin({ line: 100 }));
});
test('tax: line over job over company', () => {
  assert.equal(P.priceLine(mat(10000, { taxPercent: 0 }), { jobTaxPercent: 9, companyTaxPercent: 8.6 }).taxCents, 0);
  assert.equal(P.priceLine(mat(10000), { jobTaxPercent: 9, companyTaxPercent: 8.6 }).taxCents, 900);
});
test('blended margin and status', () => {
  const t = P.sumLines([mat(90000, { marginPercent: 10 }), mat(65000, { marginPercent: 35 })]);
  assert.equal(P.marginPercentOf(t).toFixed(1), '22.5');
  assert.equal(P.marginStatus(22.5).level, 'amber');
  assert.equal(P.marginStatus(25).level, 'green');
  assert.equal(P.marginStatus(21.9).level, 'red');
  assert.equal(P.marginStatus(null).level, 'none');
});
const est = {
  shared: [mat(7500)],
  choices: [{ id: 'a', recommended: true, lines: [mat(15000)] }, { id: 'b', lines: [mat(30000)] }],
  options: [{ id: 'x', recommended: true, lines: [mat(7500)] }, { id: 'y', lines: [mat(3000)] }],
  generalConditions: [mat(750)],
};
test('totals: recommended preselected, GC once', () => {
  const t = P.estimateTotals(est);
  assert.equal(t.sellCents, 10000 + 20000 + 10000 + 1000);
  assert.deepEqual(t.optionIds, ['x']);
  assert.equal(t.generalApplied, true);
});
test('totals: client can turn recommended Options off and add others', () => {
  assert.equal(P.estimateTotals(est, { choiceId: 'b', optionIds: [] }).sellCents, 10000 + 40000 + 1000);
  assert.equal(P.estimateTotals(est, { optionIds: ['x', 'y'] }).sellCents, 10000 + 20000 + 10000 + 4000 + 1000);
});
test('Options only estimate with nothing picked is zero', () => {
  const t = P.estimateTotals({ options: [{ id: 'x', lines: [mat(7500)] }], generalConditions: [mat(750)] });
  assert.equal(t.sellCents, 0);
  assert.equal(t.generalApplied, false);
});
test('unpicked Choice is reported, unknown ids rejected', () => {
  assert.equal(P.estimateTotals({ choices: [{ id: 'a', lines: [] }] }).needsChoice, true);
  assert.throws(() => P.estimateTotals(est, { choiceId: 'z' }));
  assert.throws(() => P.estimateTotals(est, { optionIds: ['z'] }));
});
test('deposit', () => {
  assert.equal(P.depositCents(100001, { depositPercent: 50 }), 50001);
  assert.equal(P.depositCents(1000, { depositAmountCents: 5000 }), 1000);
  assert.equal(P.depositCents(1000, {}), 0);
  assert.equal(P.depositCents(1000, { depositPercent: 100 }), 1000);
});
test('shower tile', () => {
  const r = Q.showerTile({ lengthFt: 5, widthFt: 3, heightFt: 8, walls: ['back', 'left', 'right'],
    openings: [{ widthFt: 2, heightFt: 1 }] });
  assert.deepEqual([r.floorSqFt, r.wallSqFt, r.totalSqFt], [15, 86, 101]);
  assert.equal(Q.showerTile({ lengthFt: 5, widthFt: 3, wastePercent: 10 }).totalSqFt, 16.5);
  const typed = Q.showerTile({ lengthFt: 5, widthFt: 3, typedTotalSqFt: 120 });
  assert.deepEqual([typed.totalSqFt, typed.typed], [120, true]);
  assert.equal(Q.floorArea(5, 8), 40);
});
test('estimate window', () => {
  const at = (today) => F.estimateWindow({ sentOn: '2026-12-01', today });
  assert.equal(at('2026-12-31').state, 'open');
  assert.equal(at('2027-01-01').state, 'expired');
  assert.equal(at('2027-01-01').canView, true);
  assert.equal(at('2027-01-01').canSign, false);
  assert.equal(at('2027-03-01').state, 'expired');
  assert.equal(at('2027-03-02').state, 'closed');
});
test('follow up days', () => {
  const days = (validDays) => F.followupSchedule({ sentOn: '2026-12-01', validDays }).map((f) => f.day);
  assert.deepEqual(days(30), [1, 3, 7, 14, 25]);
  assert.deepEqual(days(60), [1, 3, 7, 14, 55]);
  assert.deepEqual(days(15), [1, 3, 7, 10]);
  assert.deepEqual(days(10), [1, 3, 5]);
});
test('follow ups stop, pause, and never burst', () => {
  const base = { sentOn: '2026-12-01', today: '2026-12-09' };
  const n = F.nextFollowup({ ...base, sentDays: [1] });
  assert.equal(n.send.day, 7);
  assert.deepEqual(n.skip, [3]);
  assert.equal(F.nextFollowup({ ...base, respondedOn: '2026-12-02' }).stopped, 'responded');
  assert.equal(F.nextFollowup({ ...base, signedOn: '2026-12-02' }).stopped, 'signed');
  assert.equal(F.nextFollowup({ ...base, paused: true }).stopped, 'paused');
  assert.equal(F.nextFollowup({ ...base, sentDays: [7] }).send, null);
  assert.equal(F.nextFollowup({ sentOn: '2026-12-01', today: '2027-01-15' }).stopped, 'expired');
  assert.throws(() => F.addDays('2026-02-30', 1));
});
test('stages and warranty', () => {
  assert.equal(S.STAGES.length, 8);
  assert.equal(S.displayStage('scheduled'), 'preconstruction');
  assert.equal(S.displayStage('paid', { finalInvoicePaid: true }), 'closeout');
  assert.equal(S.displayStage('completed', { punchListDone: true, finalInvoicePaid: true }), 'completed');
  assert.equal(S.warrantyEndDate({ finishedOn: '2026-11-29' }), '2027-11-29');
  assert.equal(S.warrantyEndDate({ finishedOn: '2028-02-29' }), '2029-02-28');
  assert.equal(S.warrantyEndDate({ finishedOn: '2026-11-29', override: '2028-01-01' }), '2028-01-01');
  assert.equal(S.warrantyEndDate({}), null);
});
