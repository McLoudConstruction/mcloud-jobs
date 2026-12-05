import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, sessionSignedAt, SIGN_OUT_AFTER, PHONE_LOCK_AFTER } from '../lib/sessionGuard.js';

const now = 1_800_000_000_000;
const rec = (ago, extra = {}) => ({ uid: 'u', at: now - ago, locked: false, ...extra });
const run = o => judge({ now, uid: 'u', phone: false, ...o });

test('a first visit starts the clock', () => assert.equal(run({ record: null }).action, 'ok'));
test('12 hours without use signs out, on computer and phone', () => {
  for (const phone of [false, true]) assert.equal(run({ record: rec(SIGN_OUT_AFTER), phone }).action, 'signout');
});
test('a computer is never locked, only signed out', () => assert.equal(run({ record: rec(SIGN_OUT_AFTER - 1) }).action, 'ok'));
test('a phone locks after 5 minutes away', () => {
  assert.equal(run({ record: rec(PHONE_LOCK_AFTER - 1), phone: true }).action, 'ok');
  assert.equal(run({ record: rec(PHONE_LOCK_AFTER), phone: true }).action, 'lock');
});
test('a lock stays until opened, even after a reload', () => assert.equal(run({ record: rec(0, { locked: true }), phone: true }).action, 'lock'));
test('a lock is not lifted by a wrong answer about the screen', () => assert.equal(run({ record: rec(0, { locked: true }), phone: false }).action, 'lock'));
test('signing in again clears an old record', () => assert.equal(run({ record: rec(SIGN_OUT_AFTER * 3, { locked: true }), signedAt: now - 1000, phone: true }).action, 'ok'));
test('another person on the same device starts fresh', () => assert.equal(run({ record: rec(SIGN_OUT_AFTER * 3, { uid: 'other' }) }).action, 'ok'));
test('sign in time comes from this session token', () => {
  const token = `x.${Buffer.from(JSON.stringify({ amr: [{ method: 'password', timestamp: 1700000000 }] })).toString('base64url')}.y`;
  assert.equal(sessionSignedAt(token), 1_700_000_000_000);
  assert.equal(sessionSignedAt('junk'), 0);
});
