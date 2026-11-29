import test from 'node:test';
import assert from 'node:assert/strict';
import { staffGate } from '../lib/staffRules.js';
import { isAllowedCron } from '../lib/cronAuth.js';
import { mergeCosts } from '../lib/costMerge.js';
import { hasOpenPicks } from '../lib/openPicks.js';

test('only active staff pass the server check', () => {
  assert.equal(staffGate(null, null), false);
  assert.equal(staffGate({ app_metadata: {} }, null), false);
  assert.equal(staffGate({ app_metadata: { role: 'admin' } }, null), true);
  assert.equal(staffGate({ app_metadata: {} }, { status: 'active' }), true);
  assert.equal(staffGate({ app_metadata: { role: 'admin' } }, { status: 'disabled' }), false);
});

test('cron needs the secret once one is set', () => {
  const h = o => new Headers(o);
  assert.equal(isAllowedCron(h({ 'x-vercel-cron': '1' }), 's3'), false);
  assert.equal(isAllowedCron(h({ authorization: 'Bearer s3' }), 's3'), true);
  assert.equal(isAllowedCron(h({ authorization: 'Bearer undefined' }), undefined), false);
  assert.equal(isAllowedCron(h({ 'x-vercel-cron': '1' }), ''), true);
});

test('stored costs are laid over staff rows only where present', () => {
  const [a, b] = mergeCosts([{ id: 'a', projected_cost: null }, { id: 'b', projected_cost: 5 }],
    [{ record_id: 'a', projected_cost: 10, estimate_margin_percent: null }]);
  assert.equal(a.projected_cost, 10);
  assert.equal(b.projected_cost, 5);
});

test('open picks block signing until submitted', () => {
  assert.equal(hasOpenPicks({ estimate_mode: 'single' }, 0, 0), false);
  assert.equal(hasOpenPicks({ estimate_mode: 'single' }, 2, 0), false);
  assert.equal(hasOpenPicks({ estimate_mode: 'multi' }, 2, 0), true);
  assert.equal(hasOpenPicks({ estimate_mode: 'single' }, 0, 1), true);
  assert.equal(hasOpenPicks({ estimate_mode: 'multi', estimate_groups_submitted_at: 'x' }, 2, 1), false);
});
