import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completedRows, warrantyChange, holdProblem } from '../lib/completed.js';
import { heldJobIds, remindHolds } from '../lib/holdRun.js';

const base = { stage: 'completed', completed_at: '2026-06-10T15:00:00Z' };

test('Completed needs the punch list done and the final invoice paid', () => {
  const jobs = [
    { ...base, id: 'a', invoice_status: 'paid' },
    { ...base, id: 'b', invoice_status: 'sent' },
    { ...base, id: 'c', stage: 'paid' },
    { ...base, id: 'd', stage: 'active', invoice_status: 'paid' },
  ];
  const punchItems = [{ job_id: 'c', kind: 'punch', status: 'resolved' }, { job_id: 'a', kind: 'punch', status: 'verified' }, { job_id: 'a', kind: 'warranty', status: 'open' }];
  const { done, waiting } = completedRows({ jobs, punchItems });
  assert.deepEqual(done.map(r => r.job.id), ['a']);
  assert.deepEqual(waiting.map(r => [r.job.id, r.missing]), [['b', ['Final invoice']], ['c', ['Punch list']]]);
});

test('warranty ends a year after finishing unless a date is saved', () => {
  const jobs = [{ ...base, id: 'a', stage: 'paid' }, { ...base, id: 'b', stage: 'paid' }, { id: 'c', stage: 'paid' }];
  const { done } = completedRows({ jobs, warranties: [{ id: 'w', job_id: 'b', start_date: '2026-06-10', end_date: '2028-01-01' }] });
  const by = Object.fromEntries(done.map(r => [r.job.id, r.warrantyEnd]));
  assert.deepEqual(by, { a: '2027-06-10', b: '2028-01-01', c: null });
});

test('editing a warranty date', () => {
  const row = { job: { id: 'a' }, finishedOn: '2026-06-10', warranty: null };
  assert.deepEqual(warrantyChange(row, '2027-09-01', '2026-12-01').insert, { job_id: 'a', start_date: '2026-06-10', end_date: '2027-09-01' });
  assert.ok(warrantyChange(row, '2026-01-01', '2026-12-01').error);
  assert.ok(warrantyChange(row, '', '2026-12-01').error);
  assert.deepEqual(warrantyChange({ ...row, warranty: { start_date: '2026-06-10' } }, '2027-01-01', '2026-12-01').update, { end_date: '2027-01-01' });
  const old = { job: { id: 'z' }, finishedOn: null, warranty: null };
  assert.equal(warrantyChange(old, '2026-03-01', '2026-12-01').insert.start_date, '2026-03-01');
});

test('a hold needs a reason and a date from today on', () => {
  assert.ok(holdProblem({ reason: ' ', followUpOn: '2026-12-05' }, '2026-12-01'));
  assert.ok(holdProblem({ reason: 'Financing', followUpOn: '2026-11-30' }, '2026-12-01'));
  assert.equal(holdProblem({ reason: 'Financing', followUpOn: '2026-12-01' }, '2026-12-01'), '');
});

function client({ on = true, holds = [] } = {}) {
  const notes = [];
  return {
    notes,
    from(name) {
      let filtered = holds, single = false, write = null;
      const q = {
        select: () => q, eq: (k, v) => { if (write) filtered.filter(h => h[k] === v).forEach(h => Object.assign(h, write)); return q; },
        lte: (k, v) => { filtered = filtered.filter(h => h[k] <= v); return q; },
        is: k => { filtered = filtered.filter(h => !h[k]); return q; },
        maybeSingle: () => { single = true; return q; },
        update: patch => { write = patch; return q; },
        insert: row => { notes.push(row); return q; },
        then: resolve => resolve({ data: name === 'app_settings' && single ? { feature_job_hold: on } : filtered, error: null }),
      };
      return q;
    },
  };
}

test('a hold reminds once, on its date', async () => {
  const holds = [{ job_id: 'a', reason: 'Financing', follow_up_on: '2026-12-05', reminded_on: null }];
  const c = client({ holds });
  assert.equal(await remindHolds(c, new Date('2026-12-04T18:00:00Z')), 0);
  assert.equal(await remindHolds(c, new Date('2026-12-05T18:00:00Z')), 1);
  assert.equal(await remindHolds(c, new Date('2026-12-06T18:00:00Z')), 0);
  assert.equal(c.notes.length, 1);
});

test('nothing happens with the switch off', async () => {
  const c = client({ on: false, holds: [{ job_id: 'a', follow_up_on: '2026-01-01' }] });
  assert.equal(await remindHolds(c), 0);
  assert.equal((await heldJobIds(c, { feature_job_hold: false })).size, 0);
});
