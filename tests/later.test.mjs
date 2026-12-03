import test from 'node:test';
import assert from 'node:assert/strict';
import { laterChoices, laterProblem, dueInquiries, putOffInquiries, dayLabel } from '../lib/later.js';
import { buildRows } from '../lib/jobBoard.js';

const dates = today => Object.fromEntries(laterChoices(today).map(c => [c.label, c.date]));

test('next Monday and Tuesday are in next week', () => {
  assert.equal(dates('2026-12-03')['Next Monday'], '2026-12-07'); // Thursday
  assert.equal(dates('2026-12-03')['Next Tuesday'], '2026-12-08');
  assert.equal(dates('2026-12-07')['Next Tuesday'], '2026-12-15'); // Monday
  assert.equal(dates('2026-12-06').Tomorrow, '2026-12-07'); // Sunday
  assert.equal(dates('2026-12-06')['Next Monday'], undefined);
  assert.equal(dayLabel('2026-12-08'), 'Tue, Dec 8');
  assert.ok(laterProblem('2026-12-03', '2026-12-03'));
  assert.equal(laterProblem('2026-12-04', '2026-12-03'), '');
});

test('an inquiry hides until its day, then returns even when old', () => {
  const now = Date.parse('2026-12-03T12:00:00Z');
  const old = { stage: 'prospecting', created_at: '2026-10-01T00:00:00Z' };
  const list = [{ ...old, id: 'a', snoozed_until: '2026-12-03' }, { ...old, id: 'b', snoozed_until: '2026-12-08' }, { ...old, id: 'c' }];
  assert.deepEqual(dueInquiries(list, '2026-12-03', now).map(o => o.id), ['a']);
  assert.deepEqual(putOffInquiries(list, '2026-12-03').map(o => o.id), ['b']);
});

test('a job put off leaves Needs you and is listed with its day', () => {
  const raw = { settings: {}, jobs: [{ id: 'j', stage: 'new', customer_name: 'A' }], snoozes: [{ job_id: 'j', rule_key: 'book', until: '2026-12-08' }] };
  const [row] = buildRows(raw, { today: '2026-12-03' });
  assert.equal(row.step, null);
  assert.deepEqual([row.later[0].key, row.later[0].until], ['book', '2026-12-08']);
  const [back] = buildRows(raw, { today: '2026-12-08' });
  assert.equal(back.step.key, 'book');
  assert.equal(back.later.length, 0);
});
