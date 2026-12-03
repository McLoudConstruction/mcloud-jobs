import test from 'node:test';
import assert from 'node:assert/strict';
import { singleInvoicePlan, completionState, COMPLETION_LABEL } from '../lib/billingPlan.js';

const deposit = { id: 'a', status: 'not_sent', amount: 500, description: 'Invoice 1: Deposit' };
const balance = { id: 'b', status: 'not_sent', amount: 500.5, description: 'Invoice 2: Balance due at completion' };

test('deposit and balance become one completion invoice', () => {
  const plan = singleInvoicePlan({ invoices: [deposit, balance] });
  assert.equal(plan.amount, 1000.5);
  assert.equal(plan.keep.id, 'b');
  assert.deepEqual(plan.remove.map(i => i.id), ['a']);
  assert.equal(plan.description, `Invoice 1: ${COMPLETION_LABEL}`);
});

test('a paid deposit is left alone', () => {
  const plan = singleInvoicePlan({ invoices: [{ ...deposit, status: 'paid' }, balance] });
  assert.equal(plan.amount, 500.5);
  assert.deepEqual(plan.remove, []);
});

test('money in progress and pay applications are left alone', () => {
  assert.equal(singleInvoicePlan({ invoices: [{ ...deposit, status: 'sent' }], payments: [{ invoice_id: 'a', status: 'processing' }] }), null);
  assert.equal(singleInvoicePlan({ invoices: [{ ...balance, retainage_percent: 10 }] }), null);
});

test('with no invoices the contract price is billed once', () => {
  assert.equal(singleInvoicePlan({ invoices: [], contractPrice: 2500 }).amount, 2500);
  assert.equal(singleInvoicePlan({ invoices: [] }), null);
});

test('an already single completion invoice needs nothing', () => {
  assert.equal(singleInvoicePlan({ invoices: [{ ...balance, description: `Invoice 1: ${COMPLETION_LABEL}` }] }), null);
});

test('completion billing is tracked until nothing is owed', () => {
  const final = { description: `Invoice 1: ${COMPLETION_LABEL}`, status: 'not_sent' };
  assert.equal(completionState([deposit]), null);
  assert.equal(completionState([final]), 'unsent');
  assert.equal(completionState([{ ...final, status: 'sent' }]), 'sent');
  assert.equal(completionState([{ ...final, status: 'paid' }]), 'paid');
});
