import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isApprovedChange, isPendingChange, isWorkStopped, buildChangeOrder } from '../lib/billing.js';
import { isReminderDue, reminderGap, shouldAlertStaff, MAX_REMINDERS } from '../lib/changeOrderReminders.js';
import { renderChangeOrderPdf } from '../lib/pdf/billingPdf.js';

const sql = readFileSync(new URL('../database/migrations/supabase-migration-201-change-order-approval.sql', import.meta.url), 'utf8');
const sent = '2026-11-01T12:00:00Z';
const at = (days, extraHours = 0) => new Date(Date.parse(sent) + days * 86400000 + extraHours * 3600000);

test('typed name approval counts as approved without a signature image', () => {
  const co = { sent_at: sent, approved_at: '2026-11-02T00:00:00Z', co_signatures: {} };
  assert.equal(isApprovedChange(co), true);
  assert.equal(isPendingChange(co), false);
  assert.equal(isPendingChange({ sent_at: sent, co_signatures: {} }), true);
  assert.equal(isApprovedChange({ approved_at: 'x', declined_at: 'y' }), false);
});

test('work stopped only shows while the change is still pending', () => {
  assert.equal(isWorkStopped({ sent_at: sent, work_stopped: true }), true);
  assert.equal(isWorkStopped({ sent_at: sent, work_stopped: true, approved_at: 'x' }), false);
});

test('reminders: normal cadence is 1, 1, 2, then every 3 days', () => {
  const co = { is_mandatory: true, sent_at: sent, co_signatures: {} };
  assert.equal(isReminderDue(co, at(0, 5)), false);
  assert.equal(isReminderDue(co, at(1)), true);
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(n => reminderGap(co, n)), [1, 1, 2, 3, 3, 3]);
  const second = { ...co, approval_reminders_sent: 3, approval_last_reminder_at: at(4).toISOString() };
  assert.equal(isReminderDue(second, at(6)), false);
  assert.equal(isReminderDue(second, at(7)), true);
});

test('reminders: work stopped goes out faster', () => {
  const co = { is_mandatory: true, work_stopped: true, sent_at: sent, approval_reminders_sent: 4, approval_last_reminder_at: sent };
  assert.equal(reminderGap(co), 2);
  assert.equal(reminderGap({ ...co, work_stopped: false }), 3);
});

test('reminders stop when approved, declined, not mandatory, unsent or capped', () => {
  const base = { is_mandatory: true, sent_at: sent, co_signatures: {} };
  const later = at(30);
  assert.equal(isReminderDue({ ...base, approved_at: 'x' }, later), false);
  assert.equal(isReminderDue({ ...base, declined_at: 'x' }, later), false);
  assert.equal(isReminderDue({ ...base, is_mandatory: false }, later), false);
  assert.equal(isReminderDue({ ...base, sent_at: null }, later), false);
  assert.equal(isReminderDue({ ...base, approval_reminders_sent: MAX_REMINDERS }, later), false);
});

test('staff are alerted at set reminder counts', () => {
  assert.equal(shouldAlertStaff(3), true);
  assert.equal(shouldAlertStaff(4), false);
});

test('migration: mandatory change orders cannot be declined', () => {
  const decline = sql.slice(sql.indexOf('create or replace function decline_change_order'));
  assert.match(decline, /if co_mandatory then\s+raise exception/);
  assert.match(decline, /co_approved is not null/);
});

test('migration: approval requires checkbox, name and a matching amount', () => {
  assert.match(sql, /checkbox_accepted_in, false\) is not true then raise exception/);
  assert.match(sql, /char_length\(v_name\) < 2/);
  assert.match(sql, /amount_seen_in is distinct from co\.amount/);
});

test('migration: approval is idempotent, append only, and writes no signature image', () => {
  assert.match(sql, /'already', true/);
  assert.match(sql, /before update or delete on change_order_approvals/);
  assert.match(sql, /unique index if not exists change_order_approvals_one_per_co/);
  assert.doesNotMatch(sql, /update change_orders set co_signatures/);
  assert.doesNotMatch(sql, /\bsignature\b\s*=/);
});

test('approval record shows in the change order data and the PDF has no signature lines', async () => {
  const job = { customer_name: 'Pat Smith', project_number: 'MC26003', project_address: '1 Main St' };
  const co = { id: 'c1', amount: 1200, co_date: '2026-11-01', description: 'Replace rotted subfloor', sent_at: sent, is_mandatory: true, approved_at: '2026-11-02T15:00:00Z', approved_by_name: 'Pat Smith', co_signatures: {} };
  const data = buildChangeOrder({ job, changeOrder: co, contractPrice: 10000, settings: {}, approval: { typed_name: 'Pat Smith', amount_approved: 1200, approved_at: co.approved_at, ip_address: '203.0.113.5' } });
  assert.equal(data.approved, true);
  assert.equal(data.mandatory, true);
  assert.equal(data.approval.name, 'Pat Smith');
  assert.deepEqual(data.signatures, []);
  const pdf = await renderChangeOrderPdf(data);
  assert.ok(pdf.length > 1000);
});

const sql202 = readFileSync(new URL('../database/migrations/supabase-migration-202-change-order-signature-approval.sql', import.meta.url), 'utf8');

test('migration 202: approval needs a drawn signature, the box, a name and the amount', () => {
  assert.match(sql202, /drop function if exists approve_change_order\(uuid, text, boolean, numeric\)/);
  assert.match(sql202, /Please draw your signature to approve/);
  assert.match(sql202, /checkbox_accepted_in, false\) is not true then raise exception/);
  assert.match(sql202, /char_length\(v_name\) < 2/);
  assert.match(sql202, /amount_seen_in is distinct from co\.amount/);
  assert.match(sql202, /'already', true/);
});

test('migration 202: the signature is saved through co_signatures so the audit trigger logs it', () => {
  assert.match(sql202, /co_signatures = coalesce\(co_signatures.*'owner'/s);
  assert.match(sql202, /approval_email_sent_at/);
});

test('the approval PDF prints the customer signature and the approval record', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const job = { customer_name: 'Pat Smith', project_number: 'MC26003' };
  const co = { id: 'c1', amount: 900, co_date: '2026-11-01', description: 'Add blocking', sent_at: sent, approved_at: '2026-11-02T15:00:00Z', approved_by_name: 'Pat Smith', co_signatures: { owner: { name: 'Pat Smith', signature: png, date: '2026-11-02' } } };
  const data = buildChangeOrder({ job, changeOrder: co, contractPrice: 5000, settings: {}, approval: { typed_name: 'Pat Smith', amount_approved: 900, approved_at: co.approved_at } });
  assert.equal(data.signatures.length, 1);
  assert.ok((await renderChangeOrderPdf(data)).length > 1000);
});

test('the approval email has the amount and says a PDF is attached', async () => {
  const { buildChangeOrderApprovedEmail } = await import('../lib/emailTemplates.js');
  const mail = buildChangeOrderApprovedEmail({ customerName: 'Pat', amountLabel: '+$900.00', totalLabel: '$5,900.00', description: 'Add blocking', approvedLabel: 'November 2, 2026' });
  assert.match(mail.text, /\+\$900\.00/);
  assert.match(mail.text, /attached/);
  assert.doesNotMatch(mail.text, /[–—]/);
});

test('ShareLinkButton keeps every hook above its early return (staff only crash)', () => {
  const src = readFileSync(new URL('../components/ShareLinkButton.js', import.meta.url), 'utf8');
  const early = src.indexOf('if (!isStaff) return null;');
  assert.ok(early > 0);
  assert.doesNotMatch(src.slice(early), /\buse(State|Effect|Ref|Memo|Callback)\(/);
});
