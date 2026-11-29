import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { timelineExtras } from '../lib/portalTimeline.js';
import { computeSlots, callSettings } from '../lib/consultSlots.js';
import { buildEstimateExpiringEmail, buildCallBookedEmail, buildFollowupEmail, buildDocEmail } from '../lib/emailTemplates.js';
import { CHANGE_TYPES } from '../lib/changeTypes.js';

test('every change type has an icon', () => {
  const source = readFileSync(new URL('../components/estimate/ChangeIcon.js', import.meta.url), 'utf8');
  for (const c of CHANGE_TYPES) assert.match(source, new RegExp(`^  ${c.key}: <>`, 'm'), c.key);
});

test('timeline lists approval, payments, dates, punch items and warranty', () => {
  const job = { id: 'j1', scheduled_start_date: '2026-12-10', scheduled_end_date: '2026-12-20' };
  const entries = timelineExtras({
    job, today: '2026-12-01', approval: { approved_at: '2026-11-30T12:00:00Z' },
    payments: [{ id: 'p1', status: 'succeeded', amount_due: 1500, invoice_id: 'i1', succeeded_at: '2026-11-30T13:00:00Z' }, { id: 'p2', status: 'failed', amount_due: 1 }],
    punchItems: [{ id: 'x', kind: 'warranty', title: 'Caulk', status: 'resolved', created_at: '2026-12-01' }],
    warranty: { start_date: '2026-12-20', end_date: '2027-12-20' },
  });
  assert.deepEqual(entries.map(e => e.id), ['approval', 'payment-p1', 'schedule-start', 'schedule-end', 'punch-x', 'warranty']);
  assert.equal(entries[1].label, 'Payment received: $1,500.00');
  assert.equal(entries[2].upcoming, true);
  assert.equal(entries[4].needsAction, true);
  const later = timelineExtras({ job, today: '2027-01-01' });
  assert.deepEqual(later.map(e => e.label), ['Work started']);
});

test('ten minute calls sit inside consultation hours and respect what is booked', () => {
  const settings = { slot_minutes: 60, buffer_minutes: 30, min_notice_hours: 24, max_days_ahead: 2, max_per_day: 1, weekly_hours: { wed: [{ start: '09:00', end: '11:00' }] } };
  const now = new Date('2026-11-30T12:00:00Z'); // Monday
  const free = computeSlots({ settings: callSettings(settings), now, tz: 'America/Chicago' });
  assert.deepEqual(free.map(s => s.time), ['09:00', '09:30', '10:00', '10:30']);
  const start = new Date('2026-12-02T16:00:00Z'); // 10:00 Central, a one hour visit
  const busy = [{ start, end: new Date(start.getTime() + 3600000), counts: true }];
  assert.deepEqual(computeSlots({ settings: callSettings(settings), busy, now, tz: 'America/Chicago' }).map(s => s.time), ['09:00', '09:30']);
});

test('customer emails use the shared shell and plain punctuation', () => {
  const mails = [
    buildEstimateExpiringEmail({ customerName: 'Pat Smith', jobType: 'Bathroom', validUntilLabel: 'December 4, 2026', estimateUrl: 'https://example.com/e' }),
    buildCallBookedEmail({ customerName: 'Pat', whenLabel: 'Wed, Dec 2 at 9:00 AM', phone: '(816) 555-0100' }),
    buildFollowupEmail({ contactName: 'Pat', project: 'a ramp' }),
    buildDocEmail({ customerName: 'Pat', docType: 'proposal', url: 'https://example.com/e' }),
  ];
  for (const m of mails) {
    assert.ok(m.html.includes('mcloud-wordmark.png'));
    assert.doesNotMatch(`${m.subject} ${m.text}`, /[–—]|McLoud's|License #|Alternate/);
  }
  assert.ok(mails[0].html.includes('https://example.com/e'));
  assert.ok(mails[3].html.includes('https://example.com/e'));
});
