import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayItems, conflicts, hourRange, clock } from '../lib/dayView.js';
import { notificationAction } from '../lib/notificationActions.js';

const iso = '2026-12-04';
const day = dayItems(iso, {
  events: [{ id: 1, event_date: iso, event_time: '10:00:00', event_type: 'meeting', description: 'Bank' }, { id: 2, event_date: '2026-12-05', event_type: 'meeting' }],
  busy: [{ title: 'Dentist', start_at: `${iso}T14:00:00`, end_at: `${iso}T15:30:00` }],
  jobs: [{ id: 'j', customer_name: 'Hall', scheduled_start_date: '2026-12-01', scheduled_end_date: '2026-12-10' }, { id: 'k', scheduled_start_date: '2026-11-01' }],
});

test('a day holds only what falls on it', () => {
  assert.deepEqual(day.timed.map(t => t.key), ['ev-1', 'busy-0']);
  assert.deepEqual(day.allDay.map(t => t.key), ['job-j']);
});

test('a requested hour is checked for overlap', () => {
  assert.equal(conflicts(day.timed, '10:30').length, 1);
  assert.equal(conflicts(day.timed, '11:00').length, 0);
  assert.equal(conflicts(day.timed, '15:00').length, 1);
  assert.equal(conflicts(day.timed, '').length, 0);
});

test('the hours stretch to fit an early or late time', () => {
  assert.equal(hourRange([], '05:15')[0], 5);
  assert.equal(hourRange([], '21:00').at(-1), 21);
  assert.equal(clock(0), '12:00 AM');
});

test('alerts lead to where they are handled', () => {
  assert.equal(notificationAction({ message: 'Company 123 requested a schedule event for Dec 04: x', source_id: 'r1' }).review, 'r1');
  assert.equal(notificationAction({ message: 'She Hauled It, LLC submitted their subcontractor application — review it under Subcontractors.' }).href, '/subcontractors?applicant=She%20Hauled%20It%2C%20LLC');
  assert.equal(notificationAction({ message: 'Company 123 declined the work order for Job #1.', job_id: 'j1' }).href, '/jobs/j1?tab=Plan&section=work_orders');
  assert.equal(notificationAction({ message: 'Something nobody has written a rule for' }), null);
});
