import test from 'node:test';
import assert from 'node:assert/strict';
import { ownerCopyFor } from '../lib/ownerCopy.js';

const me = 'owner@example.com';

test('mail to customers and subs copies the owner', () => {
  for (const category of ['invoice', 'proposal', 'payment_receipt', 'work_order']) {
    assert.deepEqual(ownerCopyFor({ category, to: 'client@x.com, other@x.com' }, me), [me]);
  }
});

test('sign in links, office alerts, a blank setting and the owner as recipient get no copy', () => {
  assert.equal(ownerCopyFor({ to: 'client@x.com', sensitive: true }, me), null);
  assert.equal(ownerCopyFor({ to: 'office@x.com', noInbox: true }, me), null);
  assert.equal(ownerCopyFor({ to: 'client@x.com' }, ''), null);
  assert.equal(ownerCopyFor({ to: 'Me <OWNER@example.com>' }, me), null);
});
