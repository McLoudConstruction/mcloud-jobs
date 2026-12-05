import test from 'node:test';
import assert from 'node:assert/strict';
import { isPushEndpoint, readSubscription, subRoleGets, staffPayload, subPayload } from '../lib/pushRules.js';

test('only real push services are accepted', () => {
  for (const ok of ['https://fcm.googleapis.com/fcm/send/abc', 'https://web.push.apple.com/abc', 'https://updates.push.services.mozilla.com/wpush/v2/abc', 'https://db5p.notify.windows.com/w/?token=a']) assert.equal(isPushEndpoint(ok), true, ok);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://evil.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://evilpush.apple.com.example/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com:8443/x', 'nonsense']) assert.equal(isPushEndpoint(bad), false, bad);
});

test('a subscription needs an endpoint and both keys', () => {
  const good = { endpoint: 'https://web.push.apple.com/a', keys: { p256dh: 'k', auth: 'a' } };
  assert.deepEqual(readSubscription(good), { endpoint: good.endpoint, p256dh: 'k', auth: 'a' });
  assert.equal(readSubscription({ ...good, keys: { p256dh: 'k' } }), null);
  assert.equal(readSubscription(null), null);
});

test('crew never get money, bid or document alerts', () => {
  for (const c of ['rfp_awarded', 'rfp_reminder', 'lien_waiver_requested', 'compliance_expired', 'something_new']) {
    assert.equal(subRoleGets('crew', c), false, c);
    assert.equal(subRoleGets('admin', c), true, c);
  }
  assert.equal(subRoleGets('crew', 'schedule_change'), true);
});

test('taps stay inside the right app', () => {
  assert.equal(staffPayload({ id: '1', message: 'm', job_id: 'j' }, 'MC26014C').url, '/jobs/j');
  assert.equal(staffPayload({ id: '1', message: 'm' }).url, '/notifications');
  assert.equal(subPayload({ id: '1', category: 'x', message: 'm', link_path: 'https://evil.com' }).url, '/sub-portal/notifications');
  assert.equal(subPayload({ id: '1', category: 'punch_assigned', message: 'm', link_path: '/sub-portal/punch' }).url, '/sub-portal/punch');
});
