import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contractNotice, signatureWithNotice } from '../lib/contractNotice.js';
import { contractClauses } from '../lib/contractText.js';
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
  const read = file => readFileSync(file, 'utf8');
  for (const [page, terms] of [['app/jobs/[id]/contract/page.js', 'CommercialTerms'], ['app/jobs/[id]/residential-contract/page.js', 'ResidentialTerms']]) {
    assert.ok(read(page).includes('<ContractLienNotice />'), page);
    assert.ok(read(page).includes(`<${terms} job={job} />`), page);
    assert.ok(read(`components/contract/${terms}.js`).includes('contractClauses(job,'), terms);
    const commercial = terms === 'CommercialTerms';
    const lien = job => contractClauses(job, commercial).some(([title]) => title === "Mechanic's lien notice");
    assert.equal(lien({}), false, terms);
    assert.equal(lien({ contract_finalized_at: '2026-01-01' }), true, terms);
  }
  // The page signed once uses the same wording and carries the notice too.
  for (const file of ['components/contract/CustomerContract.js', 'components/contract/viewer/ContractViewer.js']) assert.ok(read(file).includes('<ContractLienNotice />'), file);
  const signing = read('components/contract/SignContract.js');
  assert.ok(signing.includes('<ContractLienNotice />') && signing.includes('<ContractViewer'));
  assert.ok(NOTICE_TEXT.startsWith('FAILURE OF THIS CONTRACTOR TO PAY'));
  assert.ok(NOTICE_TEXT.endsWith('PAYING FOR LABOR AND MATERIAL TWICE.'));
});
