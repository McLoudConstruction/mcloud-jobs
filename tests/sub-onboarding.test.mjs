import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { planOnboardingFollowup, owedItems } from '../lib/subOnboarding.js';
import { parseAgreement } from '../lib/subAgreement.js';
import { layoutSubAgreement } from '../lib/pdf/subAgreementPdf.js';
import { companyProfile } from '../lib/companyProfile.js';
import { buildSubWelcomeEmail, buildCoiAgentEmail } from '../lib/subOnboardingEmails.js';

const summary = { required: [{ doc_type: 'w9', status: 'missing' }, { doc_type: 'coi_gl', status: 'pending' }, { doc_type: 'agreement', status: 'ok' }] };
const start = '2026-12-01T12:00:00Z';
const on = day => new Date(Date.parse(start) + day * 86400000);
const row = stage => ({ started_at: start, reminder_stage: stage });

test('only documents the sub still owes are chased', () => {
  assert.deepEqual(owedItems(summary), ['w9']);
});

test('reminders go on day 3, 7 and 14, then the office is told', () => {
  assert.equal(planOnboardingFollowup(row(0), summary, on(2)), null);
  assert.equal(planOnboardingFollowup(row(0), summary, on(3)).stage, 1);
  assert.equal(planOnboardingFollowup(row(1), summary, on(6)), null);
  assert.equal(planOnboardingFollowup(row(1), summary, on(7)).stage, 2);
  assert.equal(planOnboardingFollowup(row(2), summary, on(14)).stage, 3);
  assert.equal(planOnboardingFollowup(row(3), summary, on(16)), null);
  assert.equal(planOnboardingFollowup(row(3), summary, on(17)).type, 'stall');
});

test('nothing is sent once cleared or while only reviews are waiting', () => {
  assert.equal(planOnboardingFollowup({ ...row(0), completed_at: start }, summary, on(9)), null);
  assert.equal(planOnboardingFollowup(row(0), { required: [{ doc_type: 'w9', status: 'pending' }] }, on(9)), null);
});

const migration = fs.readFileSync(new URL('../database/migrations/supabase-migration-218-sub-onboarding.sql', import.meta.url), 'utf8');
const text = migration.split('$agreement$')[1];

test('the seeded agreement has every section, no blanks and no dashes', async () => {
  const parsed = parseAgreement(text);
  assert.equal(parsed.clauses.length, 16);
  assert.doesNotMatch(text, /[\[\]–—]/);
  assert.match(text, /Jackson County, Missouri/);
  const { bytes } = await layoutSubAgreement({ text, company: companyProfile({}), sub: { name: 'Example Roofing LLC' } });
  assert.ok(bytes.length > 10000);
});

test('the first emails ask for what is owed', () => {
  const welcome = buildSubWelcomeEmail({ companyName: 'Acme', items: ['w9', 'agreement'], hasAgent: true });
  assert.match(welcome.text, /W-9/);
  assert.doesNotMatch(welcome.text, /insurance agent to send/);
  const agent = buildCoiAgentEmail({ subName: 'Acme', items: ['w9', 'coi_gl'], uploadUrl: 'https://example.com/x' });
  assert.match(agent.text, /General Liability certificate/);
  assert.doesNotMatch(agent.text, /W-9/);
});
