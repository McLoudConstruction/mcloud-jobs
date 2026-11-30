import test from 'node:test';
import assert from 'node:assert/strict';
import { costSummary } from '../lib/estimateTotals.js';
import { readAppSettings } from '../lib/appSettings.js';
import { paymentSucceeded } from '../lib/paymentEvents.js';

const supervision = (option_id, unit_price) => ({ option_id, category: 'labor', cost_type: 'supervision', quantity: 1, unit_price });

test('each Choice shows only its own supervision', () => {
  const rows = [supervision('a', 900), supervision('b', '700')];
  const forChoice = id => costSummary(rows.filter(r => r.option_id === id)).costByType.supervision;
  assert.equal(forChoice('a'), 900);
  assert.equal(forChoice('b'), 700);
});

test('materials and cost types add up separately', () => {
  const s = costSummary([
    { category: 'material', quantity: 2, unit_price: 10 },
    { category: 'labor', quantity: 1, unit_price: 100 },
    supervision('a', 50),
  ]);
  assert.equal(s.materialSubtotal, 20);
  assert.equal(s.laborSubtotal, 150);
  assert.deepEqual(s.costByType, { subcontractor: 100, labor: 0, supervision: 50 });
});

test('settings use the viewer function, and the table until it exists', async () => {
  const table = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 1, from: 'table' } }) }) }) }) };
  assert.equal((await readAppSettings({ ...table, rpc: async () => ({ data: { from: 'rpc' } }) })).data.from, 'rpc');
  assert.equal((await readAppSettings({ ...table, rpc: async () => ({ error: { message: 'missing' } }) })).data.from, 'table');
});

// A stand in for the database: one payment, and a record of what was written.
function fakeDb() {
  const payment = { id: 'p1', job_id: 'j1', invoice_id: 'i1', status: 'processing', total_charged: 120, payment_method: 'card' };
  const notes = [];
  const from = table => {
    let change = null;
    const q = {
      select: () => (change && table === 'payments'
        ? Promise.resolve(payment.status === 'succeeded' ? { data: [] } : (Object.assign(payment, change), { data: [{ id: payment.id }] }))
        : q),
      update: c => { change = c; return q; },
      insert: async row => { if (table === 'notifications') notes.push(row.message); return {}; },
      eq: () => q,
      neq: () => q,
      single: async () => ({ data: { ...payment } }),
      then: done => done({}),
    };
    return q;
  };
  return { db: { from }, notes };
}

test('a payment sends one receipt, even when Stripe repeats the event', async () => {
  const { db, notes } = fakeDb();
  let sent = 0;
  const send = async () => { sent += 1; return true; };
  await paymentSucceeded(db, { id: 'pi' }, send);
  await paymentSucceeded(db, { id: 'pi' }, send);
  assert.equal(sent, 1);
  assert.equal(notes.length, 1);
});

test('a receipt that fails or has no address tells the office', async () => {
  for (const send of [async () => { throw new Error('mail down'); }, async () => false]) {
    const { db, notes } = fakeDb();
    await paymentSucceeded(db, { id: 'pi' }, send);
    assert.equal(notes.length, 2);
    assert.match(notes[1], /did not send/);
  }
});
