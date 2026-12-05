import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanCode, verifiedApps, enterCode, startSetup, codeError } from '../lib/twoStep.js';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function fake({ factors = [], accept = {} } = {}) {
  const calls = [];
  return {
    calls,
    auth: { mfa: {
      challengeAndVerify: async ({ factorId, code }) => { calls.push(['verify', factorId]); return { error: accept[factorId] === code ? null : { message: 'Invalid TOTP code entered' } }; },
      listFactors: async () => ({ data: { all: factors }, error: null }),
      unenroll: async ({ factorId }) => { calls.push(['unenroll', factorId]); return { error: null }; },
      enroll: async () => { calls.push(['enroll']); return { data: { id: 'new', totp: { qr_code: 'q', secret: 's', uri: 'u' } }, error: null }; },
    } },
  };
}

test('a code is six digits and nothing else', () => {
  assert.equal(cleanCode(' 123 456 '), '123456');
  assert.equal(cleanCode('12a34567'), '123456');
});

test('only verified authenticator apps count', () => {
  const user = { factors: [{ id: 'a', factor_type: 'totp', status: 'verified' }, { id: 'b', factor_type: 'totp', status: 'unverified' }] };
  assert.deepEqual(verifiedApps(user).map(f => f.id), ['a']);
  assert.deepEqual(verifiedApps({}), []);
});

test('a code from the backup app is accepted', async () => {
  const db = fake({ accept: { backup: '222222' } });
  await enterCode(db, [{ id: 'main' }, { id: 'backup' }], '222222');
  assert.deepEqual(db.calls, [['verify', 'main'], ['verify', 'backup']]);
});

test('a wrong code is refused in plain words', async () => {
  await assert.rejects(enterCode(fake(), [{ id: 'main' }], '000000'), /That code is not right/);
  assert.match(codeError({ message: 'Request rate limit reached' }), /Too many tries/);
});

test('setup clears half finished tries and leaves working apps alone', async () => {
  const db = fake({ factors: [{ id: 'good', status: 'verified' }, { id: 'stale', status: 'unverified' }] });
  const setup = await startSetup(db, 'name');
  assert.equal(setup.secret, 's');
  assert.deepEqual(db.calls, [['unenroll', 'stale'], ['enroll']]);
});

test('Team cannot be used to get around the password rules', () => {
  const route = read('app/api/staff/update/route.js');
  const block = route.slice(route.indexOf("action === 'set_password'"));
  const write = block.indexOf('updateUserById');
  assert.ok(block.indexOf('targetUserId === caller.id') > -1 && block.indexOf('targetUserId === caller.id') < write);
  assert.ok(block.indexOf('verifiedApps(target.user)') > -1 && block.indexOf('verifiedApps(target.user)') < write);
});

test('a customer activation link cannot replace a staff password', () => {
  const route = read('app/api/portal/activate/route.js');
  const guard = route.indexOf('linkData.user.app_metadata?.role');
  assert.ok(guard > -1 && guard < route.indexOf('updateUserById(userId, { password'));
});

test('both password screens ask for a code when two step is on', () => {
  assert.match(read('components/PasswordCard.js'), /passwordIsRight[\s\S]*enterCode\(supabase, apps, code\)[\s\S]*updateUser/);
  assert.match(read('app/login/reset/page.js'), /loadApps[\s\S]*enterCode[\s\S]*updateUser/);
});

test('adding staff cannot replace the password of a login with two step on', () => {
  const lib = read('lib/staffAccounts.js');
  const guard = lib.indexOf('verifiedApps(found.user)');
  assert.ok(guard > -1 && guard < lib.indexOf('updateUserById(existingId'));
});
