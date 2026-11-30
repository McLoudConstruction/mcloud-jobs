import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterLeads, leadCounts } from '../lib/leads.js';
import { leadRows } from '../lib/jobBoard.js';

const leads = [
  { id: 'a', stage: 'prospecting', contact_name: 'Ann', date_taken: '2026-11-01' },
  { id: 'b', stage: 'site_request', company: 'Beta Co', date_taken: '2026-11-20' },
  { id: 'c', stage: 'lost', contact_name: 'Cal' },
  { id: 'd', stage: 'converted', job_id: 'j1', contact_name: 'Dee' },
];

test('open leads include site requests, newest first', () => {
  assert.deepEqual(filterLeads(leads).map(l => l.id), ['b', 'a']);
  assert.deepEqual(leadRows(leads).map(l => l.id), ['a', 'b']);
});

test('each lead stage can be counted and searched', () => {
  assert.deepEqual(leadCounts(leads), { open: 2, prospecting: 1, contacted: 0, site_request: 1, lost: 1, converted: 1 });
  assert.deepEqual(filterLeads(leads, 'open', 'beta').map(l => l.id), ['b']);
});
