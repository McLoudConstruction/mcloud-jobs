import test from 'node:test';
import assert from 'node:assert/strict';
import { startingRows, formProblem, answeredPolicies, normalizePolicies, exemptDocTypes, certificateRequests } from '../lib/insurancePolicies.js';
import { owedItems } from '../lib/subOnboarding.js';

const gl = { policy_number: 'A1', carrier: 'Acme', agent_name: 'Sam', agent_email: 'Sam@x.com', agent_phone: '8165550100', effective_date: '2026-01-01', expiry_date: '2027-01-01' };
const rows = patches => startingRows().map(r => ({ ...r, ...(patches[r.type] || {}) }));

test('workers comp and auto must be answered, umbrella need not be', () => {
  assert.equal(formProblem(rows({})).row.type, 'gl');
  assert.equal(formProblem(rows({ gl })).problem, 'answer');
  assert.equal(formProblem(rows({ gl, wc: { exempt: true, exempt_code: 'wc_sole' }, auto: { exempt: true, exempt_code: 'auto_none' } })), null);
  assert.equal(formProblem(rows({ gl, wc: { exempt: true } })).field, 'exempt_code');
  assert.equal(formProblem(rows({ gl, wc: { exempt: true, exempt_code: 'other' } })).field, 'exempt_note');
});

test('a row can take the whole policy, or just the agent, from a row above', () => {
  const list = rows({ gl, wc: { sameAs: 'policy:gl' }, auto: { sameAs: 'agent:gl', policy_number: 'B2', carrier: 'Other', effective_date: '2026-02-01', expiry_date: '2027-02-01' } });
  assert.equal(formProblem(list), null);
  const { policies } = normalizePolicies(answeredPolicies(list));
  assert.deepEqual(policies.map(p => [p.type, p.policy_number, p.agent_email]), [['gl', 'A1', 'sam@x.com'], ['wc', 'A1', 'sam@x.com'], ['auto', 'B2', 'sam@x.com']]);
  assert.equal(policies[1].same_policy_as, 'gl');
});

test('only workers comp and auto can be exempt, and every main policy is needed', () => {
  assert.ok(normalizePolicies([{ type: 'gl', carried: false }]).error);
  assert.ok(normalizePolicies([{ type: 'gl', carried: true, ...gl }]).error);
  const claim = code => normalizePolicies([{ type: 'gl', carried: true, ...gl }, { type: 'wc', carried: false, exempt_code: code }, { type: 'auto', carried: false, exempt_code: 'auto_none' }]);
  assert.ok(claim('auto_none').error);
  assert.equal(claim('wc_single_llc').policies[1].exempt_reason, 'Single member LLC with no employees');
});

test('each agent is asked only for their certificates, and exemptions are not chased', () => {
  const company = { agent_email: 'main@x.com', insurance_policies: [
    { type: 'gl', carried: true, agent_name: 'Sam', agent_email: 'sam@x.com' },
    { type: 'wc', carried: false },
    { type: 'auto', carried: true, agent_name: 'Lee', agent_email: 'lee@y.com' },
  ] };
  const summary = { required: ['w9', 'coi_gl', 'coi_wc', 'coi_auto'].map(doc_type => ({ doc_type, status: 'missing' })) };
  const items = owedItems(summary, exemptDocTypes(company.insurance_policies));
  assert.deepEqual(items, ['w9', 'coi_gl', 'coi_auto']);
  assert.deepEqual(certificateRequests(company, items).map(a => [a.email, a.items]), [['sam@x.com', ['coi_gl']], ['lee@y.com', ['coi_auto']]]);
  assert.deepEqual(certificateRequests({ agent_email: 'main@x.com' }, items)[0].items, ['coi_gl', 'coi_auto']);
});
