import test from 'node:test';
import assert from 'node:assert/strict';
import { todayLede, moneyLede, ledeText } from '../lib/ledes.js';

test('today says zero as nothing and counts one properly', () => {
  assert.equal(ledeText(todayLede({ needs: 8, waitingValue: 14817.64, waitingCount: 1, openInvoices: 0 })),
    '8 things need you. $14,817.64 is waiting on 1 client. No open invoices, and nothing is in progress or closing out.');
  assert.equal(ledeText(todayLede({ needs: 1, openInvoices: 0, inProgress: 1 })),
    '1 thing needs you. Nothing is waiting on a client. No open invoices, and 1 job is in progress with nothing closing out.');
  assert.equal(ledeText(todayLede({ needs: 0, waitingCount: 2, openInvoices: null, inProgress: 2, closing: 3 })),
    'Nothing needs you. 2 estimates are waiting on an answer. 2 jobs are in progress and 3 jobs are closing out.');
  assert.match(ledeText(todayLede({ needs: 2, openInvoices: 500 })), /\$500\.00 is out in open invoices/);
});

test('money phrases zeros as nothing', () => {
  assert.equal(ledeText(moneyLede({ revenue: 12600, income: 500 })),
    'You have sold $12,600 and collected $500 this year. No job costs are logged yet, and nothing is owed to you or by you right now.');
  assert.equal(ledeText(moneyLede({ costs: 80, receivable: 120 })),
    'Nothing has been billed or collected yet this year. $80 in job costs is logged. $120 is owed to you and nothing is owed by you.');
});

test('no dashes in lede copy', () => {
  for (const parts of [todayLede({ needs: 3 }), moneyLede({ revenue: 1, income: 1, costs: 1, payable: 1 })]) assert.doesNotMatch(ledeText(parts), /[–—]/);
});
