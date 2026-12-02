import test from 'node:test';
import assert from 'node:assert/strict';
import { quickPhase, phaseSpan, jobDatePatch } from '../lib/quickSchedule.js';

test('one day needs only a date', () => {
  const row = quickPhase({ jobId: 'j', start: '2026-12-09' });
  assert.deepEqual([row.start_date, row.end_date, row.duration_days, row.status, row.trade, row.label], ['2026-12-09', '2026-12-09', 1, 'published', null, 'Project work']);
});

test('a weekend date is kept, and longer work skips weekends unless counted', () => {
  assert.equal(quickPhase({ jobId: 'j', start: '2026-12-12' }).start_date, '2026-12-12');
  assert.equal(quickPhase({ jobId: 'j', start: '2026-12-11', days: 2 }).end_date, '2026-12-14');
  assert.equal(quickPhase({ jobId: 'j', start: '2026-12-11', days: 2, weekends: true }).end_date, '2026-12-12');
});

test('job dates follow the published items', () => {
  assert.deepEqual(phaseSpan([{ start_date: '2026-12-09', end_date: '2026-12-10' }, { start_date: '2026-12-07', end_date: '2026-12-07' }, { status: 'draft', start_date: '2026-01-01', end_date: '2027-01-01' }]), { scheduled_start_date: '2026-12-07', scheduled_end_date: '2026-12-10' });
  assert.equal(phaseSpan([]), null);
  assert.equal(jobDatePatch({ stage: 'approved' }, {}).stage, 'scheduled');
  assert.equal(jobDatePatch({ stage: 'new' }, {}).stage, undefined);
});
