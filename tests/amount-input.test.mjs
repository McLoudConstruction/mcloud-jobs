import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readAmount } from '../lib/amountInput.js';

test('money as people type it is understood', () => {
  assert.equal(readAmount('$1,000,000', 'x'), 1000000);
  assert.equal(readAmount('2.5%', 'x'), 2.5);
  assert.equal(readAmount('  ', 'x'), null);
  assert.equal(readAmount(null, 'x'), null);
});

test('anything else is refused with the box named, never saved as blank', () => {
  for (const bad of ['NaN', '1m', 'abc', '.', '1.2.3', '-5']) assert.throws(() => readAmount(bad, 'Coverage'), /Coverage needs to be a number/);
});

test('subcontractor amount boxes keep what is typed', () => {
  const src = readFileSync(new URL('../components/settings/SubcontractorSettings.js', import.meta.url), 'utf8');
  assert.ok(!/s\.set\('(compliance_min_gl_amount|default_retainage_percent)'[^)]*Number\(/.test(src));
});
