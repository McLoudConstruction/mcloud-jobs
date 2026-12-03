import test from 'node:test';
import assert from 'node:assert/strict';
import { addPhase } from '../lib/addPhase.js';

function fake(phases) {
  const log = { inserted: [], phaseUpdates: [], jobUpdates: [] };
  const client = {
    from: table => ({
      select: () => ({ eq: () => ({ order: async () => ({ data: phases, error: null }) }) }),
      insert: async row => { log.inserted.push(row); return { error: null }; },
      update: patch => ({ eq: async (col, id) => { (table === 'jobs' ? log.jobUpdates : log.phaseUpdates).push({ id, ...patch }); return { error: null }; } }),
    }),
  };
  return { client, log };
}
const existing = { id: 'a', status: 'published', sort_order: 0, label: 'Roofing', start_date: '2026-12-09', end_date: '2026-12-09', duration_days: 1, allow_weekend_work: false };

test('the first item dates the job and takes the trade as its name', async () => {
  const { client, log } = fake([]);
  await addPhase(client, { id: 'j', stage: 'approved' }, { trade: 'Masonry', start: '2026-12-04', time: '16:00', companyId: 'c', workLocation: 'outdoor' });
  const row = log.inserted[0];
  assert.deepEqual([row.label, row.status, row.start_time, row.company_id, row.work_location], ['Masonry', 'published', '16:00', 'c', 'outdoor']);
  assert.deepEqual(log.jobUpdates[0], { id: 'j', scheduled_start_date: '2026-12-04', scheduled_end_date: '2026-12-04', stage: 'scheduled' });
});

test('an earlier item goes first and widens the job dates', async () => {
  const { client, log } = fake([existing]);
  await addPhase(client, { id: 'j', stage: 'scheduled', scheduled_start_date: '2026-12-09' }, { trade: 'Masonry', start: '2026-12-07' });
  assert.equal(log.inserted[0].sort_order, 0);
  assert.equal(log.phaseUpdates[0].sort_order, 1);
  assert.equal(log.jobUpdates[0].scheduled_start_date, '2026-12-07');
  assert.equal(log.jobUpdates[0].stage, undefined);
});

test('a draft takes the item and the job is left alone; an undated job with items is not dated', async () => {
  const draft = fake([{ ...existing, status: 'draft' }]);
  await addPhase(draft.client, { id: 'j', scheduled_start_date: '2026-12-09' }, { trade: 'Masonry', start: '2026-12-10' });
  assert.equal(draft.log.inserted[0].status, 'draft');
  assert.equal(draft.log.jobUpdates.length, 0);
  const undated = fake([existing]);
  await addPhase(undated.client, { id: 'j' }, { start: '2026-12-10' });
  assert.equal(undated.log.inserted[0].label, 'Project work');
  assert.equal(undated.log.jobUpdates.length, 0);
});

test('other items keep their dates, except after project coordination', async () => {
  const plain = fake([existing]);
  await addPhase(plain.client, { id: 'j', scheduled_start_date: '2026-12-09' }, { trade: 'Masonry', start: '2026-12-07' });
  assert.equal(plain.log.phaseUpdates[0].start_date, '2026-12-09');
  const bump = fake([existing]);
  await addPhase(bump.client, { id: 'j', scheduled_start_date: '2026-12-09' }, { trade: 'Project Coordination', start: '2026-12-07', days: 2 });
  assert.equal(bump.log.phaseUpdates[0].start_date, '2026-12-11');
});
