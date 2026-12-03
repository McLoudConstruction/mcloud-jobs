import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categorizeNotification, summarizeNotification, NOTIFICATION_LABELS } from '../lib/notificationCategory.js';

const CASES = [
  ['Customer Message', 'Pat sent a message on Job #MC1 about "Tile": the contract was submitted?'],
  ['Warranty Claim', 'Warranty claim on job #MC1: Leaking faucet'],
  ['Job On Hold Follow Up', 'Follow up on a job on hold (December 3, 2026): waiting on HOA'],
  ['Compliance Override', 'Compliance override on a work order (issued): urgent repair'],
  ['Lien Waiver Override', 'Lien waiver override on a work order payment: mailed copy'],
  ['Consultation Request', 'New website consultation request from Sam — residential project. Reply to s@x.com.'],
  ['Consultation Booked', 'Consultation booked by the website chat: Sam, Friday 9 a.m. residential project.'],
  ['Website Chat', 'Website chat needs a person: Sam, wants a call. Call 555.'],
  ['Call Booked', '10 minute call booked from the estimate: Sam, 9 a.m. (Fri). Call 555.'],
  ['Estimate Approved', 'Project #MC1 (Sam) approved their estimate for $10.00. The contract is the next step.'],
  ['Estimate Expired', 'The estimate for project #MC1 (Sam) expired on December 1, 2026. It can be read but not signed.'],
  ['Contract Signed', 'Project #MC1 (Sam) signed their contract for $10.00. The deposit invoice is drafted. Send it from Money.'],
  ['Contract Submitted', 'Job #MC1 (Sam) contract was submitted and auto-advanced to Approved.'],
  ['Selections Submitted', 'Sam submitted material selections for Project #MC1: Tile.'],
  ['Selection Picked', 'Customer picked Oak for Flooring.'],
  ['Portal Invite Scheduled', 'The portal invite goes to s@x.com at 8 a.m. on Thursday, December 3. To send it sooner, use Portal Access on the job.'],
  ['Email Not Sent', 'The scheduled portal invite to s@x.com did not send. Send it from Portal Access on the job.'],
  ['Email Not Sent', 'The contract was signed, but the portal invite did not send. Send it from the contact.'],
  ['Email Not Sent', 'The receipt email for a $5.00 payment did not send: there is no customer email on the job.'],
  ['Payment Received', 'Payment received: $515.24 via card online.'],
  ['Payment Failed', 'Payment failed: $5.00 via card online.'],
  ['Ready to Invoice', 'Project #MC1 (Sam) marked Completed on an internal update and was flagged Ready to Invoice.'],
  ['Over Budget', 'Over budget: Job MC1 is now $5.00 over its $10.00 budget.'],
  ['Fix Confirmed', 'Customer confirmed a fix on job #MC1: Door'],
  ['Fix Rejected', 'Customer says a fix is not right on job #MC1: still sticks'],
  ['Punch List Review', 'Customer approved the punch list on job #MC1 — ready for your final review.'],
  ['Punch List Review', 'Customer added 2 items to the punch list on job #MC1 — needs your review.'],
  ['Punch Item Finished', 'Company 123 finished a punch item on job #MC1: Door'],
  ['Punch Item Started', 'Company 123 started a warranty repair on job #MC1: Door'],
  ['Customer Blackout Dates', 'Customer blackout dates on job #MC1: Dec 1 – Dec 3 (under notice period — needs your review before the schedule changes)'],
  ['Subcontractor Application', 'She Hauled It, LLC submitted their subcontractor application — review it under Subcontractors.'],
  ['Work Order Accepted', 'Company 123 accepted the work order for Job #MC1.'],
  ['Work Order Declined', 'Company 123 declined the work order for Job #MC-2026-0103.'],
  ['Field Progress', 'Company 123 marked field progress "in progress" on a work order for Job #MC1.'],
  ['Sub Invoice', 'Company 123 uploaded their invoice for a work order on Job #MC1.'],
  ['Sub Document to Review', 'Company 123 uploaded a General Liability certificate for review.'],
  ['Sub Document to Review', 'Company 123 uploaded an Auto certificate for review (sent by their insurance agent).'],
  ['Sub Cleared', 'Company 123 has all documents on file and is cleared for work.'],
  ['Sub Onboarding Stalled', 'Company 123 still has documents outstanding after two weeks of reminders: completed W-9.'],
  ['Agreement Signed', 'Company 123 signed the subcontractor agreement.'],
  ['License Not Held', 'Company 123 says they do not hold a trade license.'],
  ['Lien Waiver Signed', 'Company 123 signed a conditional progress lien waiver ($5.00) on job #MC1.'],
  ['Lien Waiver Question', 'Company 123 questioned a conditional progress lien waiver: wrong amount on job #MC1.'],
  ['Sub Document Expired', 'Company 123: General Liability certificate expired Aug 31, 2026.'],
  ['Sub Document Expiring', 'Company 123: General Liability certificate expires in 14 days (Dec 17, 2026).'],
  ['Bid Received', 'Company 123 submitted a proposal for "Roof" (Job #MC1).'],
  ['Bid Passed', 'Company 123 passed on "Roof".'],
  ['Bid Reconsidered', 'Company 123 is looking again at "Roof".'],
  ['Time Accepted', 'Company 123 accepted the suggested time of Fri, Dec 4 at 9:00 AM: invoices'],
  ['Time Declined', 'Company 123 turned down the suggested time of Fri, Dec 4'],
  ['Schedule Request', 'Company 123 requested a schedule event for Dec 04: Discuss open invoices'],
  ['Sub Unavailable', 'Company 123 marked themselves unavailable Dec 1 – Dec 3'],
  ['Change Order Overdue', 'A required change order on Job #MC1 is still not approved after 3 reminders. Consider calling the customer.'],
  ['Change Order Approved', 'Sam approved Add outlet on Job #MC1.'],
  ['Change Order Declined', 'Sam declined Add outlet on Job #MC1 — too costly.'],
  ['Schedule Out of Date', 'Trade breakdown changed on Project #MC1 — the schedule may be out of date.'],
  ['Low Review', 'Low review (2 stars) from Sam on job MC1 — please follow up.'],
  ['New Review', 'New review: 5 stars from Sam on job MC1.'],
  ['Sub Message', 'Company 123: can we start Monday?'],
  ['Sub Message', 'She Hauled It, LLC: running late today'],
  ['Update', 'Something nobody has written a rule for'],
];

for (const [label, message] of CASES) {
  test(`${label}: ${message.slice(0, 50)}`, () => assert.equal(categorizeNotification(message), label));
}

test('every label has a case', () => {
  const covered = new Set(CASES.map(c => c[0]));
  assert.deepEqual(NOTIFICATION_LABELS.filter(l => !covered.has(l)), []);
});

const SUMMARY_CASES = [
  ['Company 123 requested a schedule event for Dec 04: Discuss open invoices', 'Company 123', 'Dec 04: Discuss open invoices'],
  ['She Hauled It, LLC submitted their subcontractor application — review it under Subcontractors.', 'She Hauled It, LLC', ''],
  ['Website chat needs a person: Sam Lee, Needs a visit.. Call (555) 555-0100 or email s@x.com.', 'Sam Lee', 'Needs a visit'],
  ['Website chat needs a person: Sam Lee. Call (555) 555-0100.', 'Sam Lee', ''],
  ['New website consultation request from Sam (Acme) — residential project. Reply to s@x.com.', 'Sam (Acme)', 'residential project'],
  ['Company 123 uploaded a General Liability certificate for review.', 'Company 123', 'General Liability certificate'],
  ['Company 123 marked themselves unavailable Dec 1 – Dec 3', 'Company 123', 'Dec 1 – Dec 3'],
  ['Company 123: General Liability certificate expired Aug 31, 2026.', 'Company 123', 'General Liability certificate expired Aug 31, 2026'],
  ['Something nobody has written a rule for', '', 'Something nobody has written a rule for'],
];

for (const [message, who, detail] of SUMMARY_CASES) {
  test(`summary: ${message.slice(0, 50)}`, () => assert.deepEqual(summarizeNotification(message), { who, detail }));
}

test('summary: a booked consultation names the person and the day', () => {
  const s = summarizeNotification('Consultation booked by the website chat: Sam, Friday, December 4 at 9:00. Residential project. 1 Main St.');
  assert.deepEqual(s, { who: 'Sam', detail: 'Friday, December 4 at 9:00' });
});
