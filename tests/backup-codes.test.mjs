import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleBackupCodes, newCode, hashCode, CODE_COUNT } from '../lib/backupCodes.js';
import { sendSecurityAlerts, buildSecurityAlert } from '../lib/securityAlerts.js';
import { companyProfile, legalLine } from '../lib/companyProfile.js';

const NOW = Date.parse('2026-12-05T18:00:00Z');
const jwt = claims => `a.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.b`;
const amr = (method, ago = 5) => [{ method, timestamp: NOW / 1000 - ago }];

// A small stand in for the tables these use.
function fakeDb(tables) {
  const deleted = [];
  const query = name => {
    const filters = []; let op = 'select', payload;
    const q = {
      select: () => q, insert: rows => { op = 'insert'; payload = rows; return q; },
      update: patch => { op = 'update'; payload = patch; return q; }, delete: () => { op = 'delete'; return q; },
      eq: (k, v) => { filters.push(r => r[k] === v); return q; }, is: (k, v) => { filters.push(r => (r[k] ?? null) === v); return q; },
      lt: (k, v) => { filters.push(r => r[k] < v); return q; }, gt: (k, v) => { filters.push(r => r[k] > v); return q; },
      order: () => q, limit: () => q,
      maybeSingle: async () => ({ data: tables[name].find(r => filters.every(f => f(r))) || null, error: null }),
      then: (resolve) => {
        const hit = tables[name].filter(r => filters.every(f => f(r)));
        if (op === 'insert') tables[name].push(...payload.map((r, i) => ({ id: `n${tables[name].length + i}`, used_at: null, ...r })));
        if (op === 'update') hit.forEach(r => Object.assign(r, payload));
        if (op === 'delete') tables[name] = tables[name].filter(r => !hit.includes(r));
        resolve({ data: hit.map(r => ({ ...r })), error: null });
      },
    };
    return q;
  };
  return { from: query, tables, deleted, auth: { admin: { mfa: { deleteFactor: async ({ id }) => { deleted.push(id); return { error: null }; } } } } };
}

const user = { id: 'u', email: 'p@example.test', factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] };
const setup = (codes = []) => fakeDb({ staff_users: [{ id: 'u', status: 'active' }], staff_backup_codes: codes.map((c, i) => ({ id: `c${i}`, user_id: 'u', code_hash: hashCode(c), used_at: null })) });
const right = async (_e, p) => { if (p !== 'secret') throw Object.assign(new Error('no'), { status: 400 }); };
const call = (db, extra) => handleBackupCodes({ service: db, user, token: jwt({ aal: 'aal1', amr: amr('password') }), passwordIsRight: right, now: NOW, ...extra });

test('codes are made only just after an authenticator code, and kept as hashes', async () => {
  const db = setup();
  assert.equal((await call(db, { action: 'generate' })).status, 403);
  assert.equal((await call(db, { action: 'generate', token: jwt({ aal: 'aal2', amr: amr('totp', 3600) }) })).status, 403);
  const made = await call(db, { action: 'generate', token: jwt({ aal: 'aal2', amr: amr('totp') }) });
  assert.equal(made.body.codes.length, CODE_COUNT);
  assert.ok(db.tables.staff_backup_codes.every(r => !made.body.codes.includes(r.code_hash)));
  assert.match(newCode(), /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
});

test('a backup code is never enough on its own', async () => {
  const db = setup(['AAAAA-BBBBB']);
  assert.equal((await call(db, { action: 'use', code: 'AAAAA-BBBBB' })).status, 403);
  assert.equal((await call(db, { action: 'use', code: 'AAAAA-BBBBB', password: 'wrong' })).status, 403);
  assert.deepEqual(db.deleted, []);
  assert.equal(db.tables.staff_backup_codes[0].used_at, null);
});

test('a wrong code is refused before any password is tried', async () => {
  let tried = 0;
  const result = await call(setup(['AAAAA-BBBBB']), { action: 'use', code: 'CCCCC-DDDDD', password: 'x', passwordIsRight: async () => { tried++; } });
  assert.equal(result.status, 403);
  assert.equal(tried, 0);
});

test('code plus password, or code plus reset link, turns two step off once', async () => {
  for (const extra of [{ password: 'secret' }, { token: jwt({ aal: 'aal1', amr: amr('recovery') }) }]) {
    const db = setup(['AAAAA-BBBBB', 'EEEEE-FFFFF']);
    assert.equal((await call(db, { action: 'use', code: 'aaaaa bbbbb', ...extra })).status, 200);
    assert.deepEqual(db.deleted, ['f1']);
    assert.equal(db.tables.staff_backup_codes.length, 0);
  }
});

test('codes cannot be cleared while two step is on, and disabled staff get nothing', async () => {
  assert.equal((await call(setup(), { action: 'clear' })).status, 400);
  const db = setup(); db.tables.staff_users[0].status = 'disabled';
  assert.equal((await call(db, { action: 'status' })).status, 403);
});

test('each change is alerted once, and a failed send is tried again', async () => {
  const row = { id: 'e', kind: 'password_changed', email: 'p@example.test', happened_at: new Date(NOW).toISOString(), claimed_at: null, sent_at: null, attempts: 0 };
  const db = fakeDb({ security_events: [row] });
  assert.deepEqual(await sendSecurityAlerts(db, async () => { throw new Error('down'); }, NOW), { sent: 0, failed: 1 });
  const mail = [];
  assert.deepEqual(await sendSecurityAlerts(db, async m => mail.push(m), NOW), { sent: 1, failed: 0 });
  assert.deepEqual(await sendSecurityAlerts(db, async m => mail.push(m), NOW), { sent: 0, failed: 0 });
  assert.equal(mail.length, 1);
  assert.equal(mail[0].sensitive, true);
});

test('alert wording follows the copy rules', () => {
  for (const kind of ['password_changed', 'email_changed', 'app_added', 'app_removed']) {
    const m = buildSecurityAlert({ kind, happened_at: '2026-12-05T18:00:00Z' });
    assert.ok(!/[—–]/.test(m.subject + m.text));
    assert.match(m.text, /If it was not you/);
  }
});

test('the DBA name is used where documents name the business', () => {
  assert.equal(companyProfile({ company_dba: ' Other Name ' }).brandName, 'Other Name');
  assert.match(companyProfile({ company_dba: 'Other Name' }).warranty, /^Other Name warrants/);
  assert.equal(companyProfile({ company_dba: null }).brandName, 'McLoud Construction');
  assert.match(legalLine(companyProfile({ company_legal_name: 'X LLC', company_dba: 'Y' })), /X LLC · Doing business as Y/);
});

test('the migration keeps new tables private and never blocks a sign in', () => {
  const sql = readFileSync(new URL('../database/migrations/supabase-migration-228-two-step-alerts-and-dba.sql', import.meta.url), 'utf8');
  for (const t of ['staff_backup_codes', 'security_events']) {
    assert.match(sql, new RegExp(`alter table ${t} enable row level security`));
    assert.match(sql, new RegExp(`revoke all on ${t} from public, anon, authenticated`));
  }
  assert.match(sql, /exception when others then\s+raise warning 'Security alert skipped/);
  assert.match(sql, /'company_dba'/);
});
