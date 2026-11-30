import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contractNotice, signatureWithNotice } from '../lib/contractNotice.js';
import { NOTICE_TEXT, NOTICE_VERSION } from '../lib/noticeToOwner.js';

test('unsigned Missouri contracts show the statutory notice', () => {
  assert.equal(contractNotice({ governing_state: 'Missouri' }), 'statutory');
  assert.equal(contractNotice({}), 'statutory');
  assert.equal(contractNotice({ governing_state: 'Kansas' }), 'other');
});

test('contracts signed earlier keep what was signed', () => {
  assert.equal(contractNotice({ contract_signatures: { owner: { signature: 'x' } } }), 'earlier');
  assert.equal(contractNotice({ contract_finalized_at: '2026-01-01' }), 'earlier');
});

test('a new signature records the notice and keeps showing it', () => {
  const payload = signatureWithNotice({ governing_state: 'Missouri' }, 'owner', { signature: 'x' });
  assert.equal(payload.notice_version, NOTICE_VERSION);
  assert.equal(contractNotice({ contract_signatures: { owner: payload }, contract_finalized_at: '2026-12-01' }), 'statutory');
  assert.equal(signatureWithNotice({}, 'owner', null), null);
  assert.equal(signatureWithNotice({ governing_state: 'Kansas' }, 'owner', { signature: 'x' }).notice_version, undefined);
});

test('both contracts carry the notice and the old wording is only shown for earlier ones', () => {
  for (const file of ['app/jobs/[id]/contract/page.js', 'app/jobs/[id]/residential-contract/page.js']) {
    const page = readFileSync(file, 'utf8');
    assert.ok(page.includes('<ContractLienNotice />'), file);
    assert.ok(page.includes("{lienNotice !== 'statutory' && ("), file);
  }
  assert.ok(NOTICE_TEXT.startsWith('FAILURE OF THIS CONTRACTOR TO PAY'));
  assert.ok(NOTICE_TEXT.endsWith('PAYING FOR LABOR AND MATERIAL TWICE.'));
});
