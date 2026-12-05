import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifySignature, readEvent } from '../lib/resendEvents.js';
import { statusFor, viewedAfter } from '../lib/deliveryStatus.js';

const key = Buffer.from('a test signing key');
const secret = `whsec_${key.toString('base64')}`;
const now = 1_800_000_000_000;
const signed = (body, timestamp = String(now / 1000)) => ({
  secret, body, id: 'msg_1', timestamp, now,
  signature: `v1,${createHmac('sha256', key).update(`msg_1.${timestamp}.${body}`).digest('base64')}`,
});

test('only a correctly signed, recent request passes', () => {
  assert.equal(verifySignature(signed('{}')), true);
  assert.equal(verifySignature({ ...signed('{}'), signature: `v1,AAAA ${signed('{}').signature}` }), true);
  assert.equal(verifySignature({ ...signed('{}'), body: '{"a":1}' }), false);
  assert.equal(verifySignature(signed('{}', String(now / 1000 - 301))), false);
  assert.equal(verifySignature(signed('{}', 'soon')), false);
  assert.equal(verifySignature({ ...signed('{}'), signature: null }), false);
});

test('opens and clicks are ignored, and only hard bounces and spam reports block', () => {
  const e = (type, extra = {}) => readEvent({ type, data: { email_id: 'x', to: ['a@b.com'], ...extra } });
  assert.equal(e('email.opened'), null);
  assert.equal(e('email.clicked'), null);
  assert.equal(e('email.delivered').block, false);
  assert.equal(e('email.bounced', { bounce: { type: 'Permanent', message: 'no such user' } }).block, true);
  assert.equal(e('email.bounced', { bounce: { type: 'Temporary' } }).block, false);
  assert.equal(e('email.complained').block, true);
});

test('the log shows delivery and the first view after the send', () => {
  const row = { status: 'sent', job_id: 'j', category: 'proposal', sent_at: '2026-12-01T00:00:00Z' };
  assert.equal(statusFor(row).label, 'Sent');
  assert.equal(statusFor(row, { status: 'bounced' }).label, 'Bounced');
  assert.equal(statusFor({ ...row, status: 'failed' }).label, 'Failed');
  const opens = [{ job_id: 'j', created_at: '2026-11-30T00:00:00Z' }, { job_id: 'j', created_at: '2026-12-03T00:00:00Z' }, { job_id: 'j', created_at: '2026-12-02T00:00:00Z' }];
  assert.equal(viewedAfter(row, opens), '2026-12-02T00:00:00Z');
  assert.equal(viewedAfter({ ...row, category: 'invoice' }, opens), null);
});
