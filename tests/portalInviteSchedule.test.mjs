import test from 'node:test';
import assert from 'node:assert/strict';
import { nextMorning, inviteWhenLabel, inviteHandled } from '../lib/portalInviteSchedule.js';
import { buildDocEmail, buildProposalFollowupEmail } from '../lib/emailTemplates.js';

const at = iso => nextMorning(new Date(iso), 'America/Chicago').toISOString();

test('the invite goes at 8 a.m. Central the next day, winter and summer', () => {
  assert.equal(at('2026-12-02T20:19:00Z'), '2026-12-03T14:00:00.000Z');
  assert.equal(at('2026-12-03T05:30:00Z'), '2026-12-03T14:00:00.000Z'); // 11:30 p.m. Central
  assert.equal(at('2026-12-03T07:00:00Z'), '2026-12-04T14:00:00.000Z'); // 1 a.m. Central
  assert.equal(at('2027-07-10T18:00:00Z'), '2027-07-11T13:00:00.000Z');
  assert.equal(at('2027-03-13T18:00:00Z'), '2027-03-14T13:00:00.000Z'); // clocks change
  assert.equal(at('2026-12-31T18:00:00Z'), '2027-01-01T14:00:00.000Z');
  assert.equal(inviteWhenLabel('2026-12-03T14:00:00Z', 'America/Chicago'), '8 a.m. on Thursday, December 3');
});

test('an invite sent by hand or an active account is not sent again', () => {
  const queued = '2026-12-02T20:00:00Z';
  assert.equal(inviteHandled(null, queued), false);
  assert.equal(inviteHandled({ invited_at: '2026-11-01T00:00:00Z' }, queued), false);
  assert.equal(inviteHandled({ invited_at: '2026-12-02T21:00:00Z' }, queued), true);
  assert.equal(inviteHandled({ activated_at: '2026-10-01T00:00:00Z' }, queued), true);
});

test('estimate emails carry the no login link and do not ask for a sign in', () => {
  const url = 'https://jobs.example.com/p/abc';
  const sent = buildDocEmail({ customerName: 'Pat', docType: 'proposal', url });
  assert.ok(sent.html.includes(url));
  assert.ok(!/Sign in with the email/.test(sent.text));
  assert.ok(buildProposalFollowupEmail({ customerName: 'Pat', estimateUrl: url }).html.includes(url));
});
