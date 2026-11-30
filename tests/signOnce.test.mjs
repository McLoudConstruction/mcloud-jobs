import test from 'node:test';
import assert from 'node:assert/strict';
import { canSignOnce, signQuery, readPicks, maskEmail } from '../lib/signOnce.js';

const doc = { priced: true, sent: true, daysLeft: 5, submitted: false, open: true, proposalId: null };

test('signing needs the switch, a price, a sent and current estimate', () => {
  assert.equal(canSignOnce({ enabled: true, doc }), true);
  assert.equal(canSignOnce({ enabled: false, doc }), false);
  assert.equal(canSignOnce({ enabled: true, doc: { ...doc, priced: false } }), false);
  assert.equal(canSignOnce({ enabled: true, doc: { ...doc, sent: false } }), false);
  assert.equal(canSignOnce({ enabled: true, doc: { ...doc, daysLeft: -1 } }), false);
  assert.equal(canSignOnce({ enabled: true, doc: { ...doc, daysLeft: 0 } }), true);
  assert.equal(canSignOnce({ enabled: true, doc: { ...doc, open: false } }), false);
  assert.equal(canSignOnce({ enabled: true, doc: { ...doc, open: false, proposalId: 'x' } }), true);
});

test('picks survive the trip to the signing page', () => {
  const a = '11111111-1111-4111-8111-111111111111';
  const b = '22222222-2222-4222-8222-222222222222';
  assert.deepEqual(readPicks(signQuery({ choiceId: a, optionIds: [b] })), { choiceId: a, optionIds: [b] });
  assert.deepEqual(readPicks(signQuery({ choiceId: null, optionIds: [] })), { choiceId: null, optionIds: [] });
  assert.deepEqual(readPicks(''), { choiceId: null, optionIds: null });
  assert.deepEqual(readPicks('?choice=nope&options=bad'), { choiceId: null, optionIds: [] });
});

test('the email is masked', () => {
  assert.equal(maskEmail('jane@example.com'), 'j***@example.com');
  assert.equal(maskEmail(''), 'your email');
});
