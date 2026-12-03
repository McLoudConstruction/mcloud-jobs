import test from 'node:test';
import assert from 'node:assert/strict';
import { jobStartTime, pushLocation } from '../lib/calendarPush.js';

const job = { id: 'a', scheduled_start_date: '2026-12-04', scheduled_end_date: '2026-12-04', project_address: '1 Main St' };
const phase = (over = {}) => ({ job_id: 'a', status: 'published', start_date: '2026-12-04', end_date: '2026-12-04', start_time: '16:00:00', ...over });

test('a one day job takes the earliest published time', () => {
  assert.equal(jobStartTime(job, [phase(), phase({ start_time: '09:30:00' })]), '09:30:00');
});

test('drafts, other jobs and longer jobs stay all day', () => {
  assert.equal(jobStartTime(job, [phase({ status: 'draft' }), phase({ job_id: 'b' })]), null);
  assert.equal(jobStartTime({ ...job, scheduled_end_date: '2026-12-08' }, [phase()]), null);
});

test('the location is the project address', () => {
  assert.equal(pushLocation(job), '1 Main St');
  assert.equal(pushLocation(null), '');
});
