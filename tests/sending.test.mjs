import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { usesSchedule, planFollowup, followupList, sendWindow, estimateLinkExpiry } from '../lib/followupRun.js';
import { respondedJobs } from '../lib/followupResponses.js';

const settings = { feature_followup_schedule: true, followup_schedule_since: '2026-12-01', default_estimate_valid_days: 30 };
const job = { id: 'j1', proposal_sent_at: '2026-12-02T18:00:00Z', stage: 'proposal_sent', customer_email: 'Pat@Example.com' };
const on = d => new Date(`${d}T18:00:00Z`);

test('new follow ups only cover estimates sent after they are switched on', () => {
  assert.equal(usesSchedule(job, settings), true);
  assert.equal(usesSchedule({ ...job, proposal_sent_at: '2026-11-20T18:00:00Z' }, settings), false);
  assert.equal(usesSchedule(job, { ...settings, feature_followup_schedule: false }), false);
  assert.equal(usesSchedule(job, {}), false);
  assert.equal(usesSchedule({ ...job, proposal_sent_at: null }, settings), false);
});

test('follow ups go on days 1, 3, 7, 14 and 25 and never twice', () => {
  let state = null;
  const sent = [];
  for (let i = 0; i <= 40; i++) {
    const now = new Date(Date.parse('2026-12-02T18:00:00Z') + i * 86400000);
    const plan = planFollowup({ job, settings, state, now });
    if (plan.send) { sent.push(i); state = { sent_on: plan.sentOn, days: plan.days }; }
    assert.equal(planFollowup({ job, settings, state, now }).send, null);
  }
  assert.deepEqual(sent, [1, 3, 7, 14, 25]);
});

test('a missed run sends one message, not a pile', () => {
  const plan = planFollowup({ job, settings, state: null, now: on('2026-12-12') });
  assert.equal(plan.send.day, 7);
  assert.deepEqual(plan.days, [1, 3, 7]);
});

test('pause, response and signature all stop follow ups', () => {
  const now = on('2026-12-05');
  assert.equal(planFollowup({ job, settings, state: { paused: true }, now }).send, null);
  assert.equal(planFollowup({ job, settings, responded: true, now }).send, null);
  assert.equal(planFollowup({ job: { ...job, contract_finalized_at: '2026-12-04T00:00:00Z', customer_signature: 'x' }, settings, now }).send, null);
  assert.equal(planFollowup({ job: { ...job, estimate_groups_submitted_at: '2026-12-04T00:00:00Z' }, settings, now }).send, null);
});

test('sending the estimate again starts the days over', () => {
  const again = { ...job, proposal_sent_at: '2026-12-20T18:00:00Z' };
  const plan = planFollowup({ job: again, settings, state: { sent_on: '2026-12-02', days: [1, 3, 7, 14] }, now: on('2026-12-21') });
  assert.equal(plan.send.day, 1);
});

test('nothing goes after the estimate expires', () => {
  const short = { ...job, estimate_valid_days: 10 };
  assert.deepEqual(followupList({ job: short, settings, now: on('2026-12-02') }).map(f => f.day), [1, 3, 5]);
  assert.equal(planFollowup({ job: short, settings, now: on('2026-12-30') }).send, null);
  assert.equal(sendWindow(short, settings, on('2026-12-30')).state, 'expired');
});

test('estimate links last 90 days from sending', () => {
  const now = on('2026-12-10');
  assert.equal(estimateLinkExpiry({ sentAt: '2026-12-02T18:00:00Z', now }).toISOString().slice(0, 10), '2027-03-02');
  assert.equal(estimateLinkExpiry({ sentAt: '2026-01-01T00:00:00Z', now }).toISOString().slice(0, 10), '2027-01-09');
  assert.equal(estimateLinkExpiry({ now }).toISOString().slice(0, 10), '2027-03-10');
});

function fakeClient(tables, failing) {
  return {
    from(name) {
      const q = {
        select: () => q, eq: () => q, in: () => q, gt: () => q,
        then: resolve => resolve(name === failing ? { data: null, error: { message: 'boom' } } : { data: tables[name] || [], error: null }),
      };
      return q;
    },
  };
}

test('questions, calls, approvals and replies count as a response', async () => {
  const after = '2026-12-03T00:00:00Z';
  const check = tables => respondedJobs(fakeClient(tables), [job]).then(s => s.has('j1'));
  assert.equal(await check({}), false);
  assert.equal(await check({ job_questions: [{ job_id: 'j1', created_at: after }] }), true);
  assert.equal(await check({ job_questions: [{ job_id: 'j1', created_at: '2026-12-01T00:00:00Z' }] }), false);
  assert.equal(await check({ consult_bookings: [{ job_id: 'j1', created_at: after }] }), true);
  assert.equal(await check({ estimate_approvals: [{ job_id: 'j1' }] }), true);
  assert.equal(await check({ email_messages: [{ job_id: 'j1', from_email: 'Pat <pat@example.com>', received_at: after }] }), true);
  assert.equal(await check({ email_messages: [{ job_id: 'j1', from_email: 'vendor@example.com', received_at: after }] }), false);
});

test('a failed read stops sending', async () => {
  await assert.rejects(respondedJobs(fakeClient({}, 'job_questions'), [job]));
});

// Database calls have no .catch, so using it throws instead of ignoring errors.
// Follows each call chain, skipping over what is inside the brackets.
function chainUsesCatch(source) {
  for (const m of source.matchAll(/\bawait\s+(?:supabase|admin)\s*(?=\.\s*(?:from|rpc)\()/g)) {
    let i = m.index + m[0].length;
    for (;;) {
      const call = /^\s*\.\s*(\w+)\s*\(/.exec(source.slice(i, i + 200));
      if (!call) break;
      if (call[1] === 'catch') return true;
      i += call[0].length;
      for (let depth = 1; depth && i < source.length; i++) depth += source[i] === '(' ? 1 : source[i] === ')' ? -1 : 0;
    }
  }
  return false;
}

test('no database call uses catch', () => {
  assert.equal(chainUsesCatch("await supabase.from('a').upsert(\n { a: (y) },\n { onConflict: 'z' }\n ).catch(() => {});"), true);
  assert.equal(chainUsesCatch("await supabase.rpc('m').then(f);\nfetch(x).catch(() => {});"), false);
  const files = dir => readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.js') ? [p] : [];
  });
  assert.deepEqual(['app', 'components', 'lib'].flatMap(files).filter(p => chainUsesCatch(readFileSync(p, 'utf8'))), []);
});
