import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visitPayload, splitVisits, visitWhen } from '../lib/visits.js';
import { nextSteps } from '../lib/nextUp.js';

test('a walkthrough needs only a date and goes on the job', () => {
  const p = visitPayload({ jobId: 'j', type: 'bid_walk', date: '2026-12-02', time: '', share: false, userId: 'u' });
  assert.equal(p.event_time, null);
  assert.equal('show_to_customer' in p, false);
  assert.deepEqual(p.assigned_staff_ids, ['u']);
});

test('upcoming visits come first and times read plainly', () => {
  const v = [{ event_date: '2026-11-01' }, { event_date: '2026-12-09' }, { event_date: '2026-12-02', event_time: '14:30:00' }];
  const { upcoming, past } = splitVisits(v, '2026-11-30');
  assert.deepEqual(upcoming.map(x => x.event_date), ['2026-12-02', '2026-12-09']);
  assert.equal(past.length, 1);
  assert.equal(visitWhen(upcoming[0]), 'Wed, Dec 2 at 2:30 PM');
});

test('a new lead is asked to book the walkthrough', () => {
  const step = nextSteps({ stage: 'new' }, {}, '2026-11-30')[0];
  assert.equal(step.action.label, 'Book walkthrough');
  assert.equal(step.action.dest, 'schedule');
});
