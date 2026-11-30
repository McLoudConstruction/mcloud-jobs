import test from 'node:test';
import assert from 'node:assert/strict';
import { moneyOverview } from '../lib/moneyOverview.js';

const now = new Date('2026-11-30T12:00:00');
const jobs = [
  { id: 'a', stage: 'active', approved_at: '2026-10-05T12:00:00', contract_price: 8400, invoice_status: 'sent', invoice_amount: 999 },
  { id: 'b', stage: 'completed', approved_at: '2026-11-02T12:00:00', contract_price: 4200, invoice_status: 'paid', invoice_amount: 500, invoiced_at: '2026-11-10T12:00:00' },
  { id: 'c', stage: 'proposal_delivered', contract_price: 14817.64 },
  { id: 'd', stage: 'lost', contract_price: 100 },
];
const draws = [{ job_id: 'a', status: 'paid', amount: 1000, paid_at: '2026-10-20T12:00:00' }, { job_id: 'a', status: 'sent', amount: 2000 }, { job_id: 'a', status: 'not_sent', amount: 5400 }];
const jobCosts = [{ job_id: 'a', status: 'actual', amount: 300 }, { job_id: 'a', status: 'committed', amount: 100 }];

test('totals, months and job lines', () => {
  const m = moneyOverview({ jobs, draws, jobCosts }, now);
  assert.equal(m.revenueYtd, 12600);
  assert.equal(m.incomeYtd, 1500);
  assert.equal(m.openAR, 2000);
  assert.equal(m.grossProfit, 1200);
  assert.equal(m.months[9].revenue, 8400);
  assert.equal(m.months[10].income, 500);
  const a = m.rows.find(r => r.id === 'a');
  assert.deepEqual([a.billed, a.collected, a.total], [3000, 1000, 400]);
  assert.equal(m.rows.some(r => r.id === 'd'), false);
  assert.equal(m.totals.contract, 12600);
  assert.equal(Math.round(m.totals.marginPercent * 10) / 10, 95.2);
});

test('an estimate not yet won is listed but not totalled, and no costs means no margin', () => {
  const m = moneyOverview({ jobs: [jobs[2]] }, now);
  assert.equal(m.rows[0].won, false);
  assert.equal(m.totals.contract, 0);
  assert.equal(m.totals.marginPercent, null);
});
