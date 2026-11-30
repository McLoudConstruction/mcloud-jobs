import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tracksOutside, isSentOutside, sentOutsidePatch, undoSentOutsidePatch, needsOwnerNotice, middayOf } from '../lib/outsideContract.js';
import { usesSchedule } from '../lib/followupRun.js';
import { nextSteps } from '../lib/nextUp.js';
import { canSignOnce } from '../lib/signOnce.js';
import { viewOf } from '../lib/jobBoard.js';

const settings = { feature_followup_schedule: true, followup_schedule_since: '2026-01-01' };

test('marking an estimate as sent moves the job to Estimate and sends no reminders', () => {
  const job = { id: 'a', stage: 'inspected', estimate_sent_outside_at: null };
  const sent = { ...job, ...sentOutsidePatch(job, '2026-11-30') };
  assert.equal(sent.stage, 'proposal_delivered');
  assert.equal(viewOf(sent), 'waiting');
  assert.ok(isSentOutside(sent));
  assert.equal(usesSchedule(sent, settings), false);
  // The database may hand the same moment back written differently.
  assert.ok(isSentOutside({ ...sent, estimate_sent_outside_at: '2026-11-30T12:00:00-06:00' }));
});

test('sending through the platform afterwards turns reminders back on', () => {
  const job = { stage: 'proposal_delivered', ...sentOutsidePatch({ stage: 'new' }, '2026-11-20') };
  const resent = { ...job, proposal_sent_at: '2026-11-30T20:00:00Z' };
  assert.equal(isSentOutside(resent), false);
  assert.equal(usesSchedule(resent, settings), true);
});

test('undo clears the record and steps back one stage only', () => {
  assert.deepEqual(undoSentOutsidePatch({ stage: 'proposal_delivered' }), { proposal_sent_at: null, estimate_sent_outside_at: null, stage: 'inspected' });
  assert.equal('stage' in undoSentOutsidePatch({ stage: 'approved' }), false);
  assert.equal('stage' in sentOutsidePatch({ stage: 'approved' }, '2026-11-30'), false);
  assert.throws(() => middayOf(''), RangeError);
});

test('a job on the client contract asks for their signature, not ours', () => {
  const job = { stage: 'approved', contract_source: 'client', customer_name: 'Acme' };
  const keys = nextSteps(job, {}, '2026-11-30').map(s => s.key);
  assert.ok(keys.includes('client-contract') && keys.includes('notice'));
  assert.ok(!keys.includes('contract'));
  assert.equal(canSignOnce({ enabled: true, doc: { priced: true, sent: true, open: true, daysLeft: 5, clientContract: true } }), false);
});

test('the lien notice reminder is for Missouri jobs on their contract', () => {
  assert.ok(needsOwnerNotice({ contract_source: 'client' }));
  assert.ok(!needsOwnerNotice({ contract_source: 'client', governing_state: 'Kansas' }));
  assert.ok(!needsOwnerNotice({ contract_source: 'client', notice_to_owner_given_on: '2026-11-30' }));
  assert.ok(!needsOwnerNotice({}));
});

test('nothing shows before the migration is run', () => {
  assert.equal(tracksOutside({ id: 'a' }), false);
  assert.equal(tracksOutside({ id: 'a', estimate_sent_outside_at: null }), true);
});
