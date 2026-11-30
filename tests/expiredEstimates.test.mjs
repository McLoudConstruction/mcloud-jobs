import test from 'node:test';
import assert from 'node:assert/strict';
import { expiryNotice } from '../lib/expiredEstimates.js';

const now = new Date('2026-12-10T18:00:00Z');
const job = { stage: 'proposal_delivered', project_number: 'MC1', customer_name: 'Jane', proposal_sent_at: '2026-11-05T18:00:00Z' };

test('a recently expired estimate gets a notice', () => {
  assert.match(expiryNotice(job, {}, now), /MC1 \(Jane\) expired on December 5, 2026/);
});

test('no notice when signed, picked, current, lost or long expired', () => {
  assert.equal(expiryNotice({ ...job, contract_finalized_at: 'x' }, {}, now), null);
  assert.equal(expiryNotice({ ...job, estimate_groups_submitted_at: 'x' }, {}, now), null);
  assert.equal(expiryNotice({ ...job, estimate_valid_until: '2026-12-10' }, {}, now), null);
  assert.equal(expiryNotice({ ...job, stage: 'lost' }, {}, now), null);
  assert.equal(expiryNotice({ ...job, stage: 'approved' }, {}, now), null);
  assert.equal(expiryNotice({ ...job, estimate_valid_until: '2026-11-01' }, {}, now), null);
  assert.equal(expiryNotice({ ...job, proposal_sent_at: null }, {}, now), null);
});
