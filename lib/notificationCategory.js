// Every notification is a freeform `message` sentence written where it is
// created (database functions and API routes). There is no category column,
// so the label is read from the wording, which also labels old alerts.
// Order matters: the first match wins. Add a rule here, and a case in
// tests/notification-category.test.mjs, whenever a new alert is written.
const PATTERNS = [
  // Messages carry someone's own words, so they are matched first.
  { label: 'Customer Message', test: /^.{1,80}? sent a message on job\b/i },
  { label: 'Warranty Claim', test: /^warranty claim\b/i },
  { label: 'Job On Hold Follow Up', test: /^follow up on a job on hold/i },
  { label: 'Compliance Override', test: /^compliance override/i },
  { label: 'Lien Waiver Override', test: /^lien waiver override/i },

  // Leads and the website
  { label: 'Consultation Request', test: /^new website consultation request/i },
  { label: 'Consultation Booked', test: /^consultation booked/i },
  { label: 'Website Chat', test: /^website chat needs a person/i },
  { label: 'Call Booked', test: /call booked from the estimate/i },

  // Estimates, contracts and selections
  { label: 'Estimate Approved', test: /approved their estimate/i },
  { label: 'Estimate Expired', test: /^the estimate for project .* expired on/i },
  { label: 'Contract Signed', test: /signed their contract/i },
  { label: 'Contract Submitted', test: /contract was submitted/i },
  { label: 'Selections Submitted', test: /submitted material selections/i },
  { label: 'Selection Picked', test: /^customer picked /i },
  { label: 'Portal Invite Scheduled', test: /^the portal invite goes to/i },
  { label: 'Email Not Sent', test: /(portal invite|receipt email)\b.* did not send/i },

  // Money
  { label: 'Payment Received', test: /^payment received/i },
  { label: 'Payment Failed', test: /^payment failed/i },
  { label: 'Ready to Invoice', test: /flagged ready to invoice/i },
  { label: 'Over Budget', test: /^over budget:/i },

  // Punch list, warranty and customer dates
  { label: 'Fix Confirmed', test: /^customer confirmed a fix/i },
  { label: 'Fix Rejected', test: /^customer says a fix is not right/i },
  { label: 'Punch List Review', test: /^customer (approved the punch list|added \d+ items? to the punch list)/i },
  { label: 'Punch Item Finished', test: / finished a (punch item|warranty repair)/i },
  { label: 'Punch Item Started', test: / started a (punch item|warranty repair)/i },
  { label: 'Customer Blackout Dates', test: /^customer blackout dates/i },

  // Subcontractors
  { label: 'Subcontractor Application', test: /submitted their subcontractor application/i },
  { label: 'Work Order Accepted', test: / accepted the work order for job/i },
  { label: 'Work Order Declined', test: / declined the work order for job/i },
  { label: 'Field Progress', test: /marked field progress/i },
  { label: 'Sub Invoice', test: /uploaded their invoice/i },
  { label: 'Sub Document to Review', test: / uploaded an? .+ for review( \(sent by their insurance agent\))?\.$/i },
  { label: 'Sub Cleared', test: / has all documents on file and is cleared for work/i },
  { label: 'Sub Onboarding Stalled', test: / still has documents outstanding/i },
  { label: 'Agreement Signed', test: / signed the subcontractor agreement/i },
  { label: 'License Not Held', test: / says they do not hold a trade license/i },
  { label: 'Lien Waiver Signed', test: / signed an? .*lien waiver/i },
  { label: 'Lien Waiver Question', test: / questioned an? .*lien waiver/i },
  { label: 'Sub Document Expired', test: /^[^:]+: .+ expired [A-Z][a-z]{2} \d.*\.$/ },
  { label: 'Sub Document Expiring', test: /^[^:]+: .+ expires .+\.$/ },
  { label: 'Bid Received', test: /submitted a proposal for/i },
  { label: 'Bid Passed', test: / passed on "/i },
  { label: 'Bid Reconsidered', test: / is looking again at "/i },
  { label: 'Time Accepted', test: / accepted the suggested time of /i },
  { label: 'Time Declined', test: / turned down the suggested time of /i },
  { label: 'Schedule Request', test: / requested a schedule event for/i },
  { label: 'Sub Unavailable', test: / marked themselves unavailable/i },

  // Change orders and scheduling
  { label: 'Change Order Overdue', test: /^a required change order .* still not approved/i },
  { label: 'Change Order Approved', test: / approved .+ on job #/i },
  { label: 'Change Order Declined', test: / declined .+ on job #/i },
  { label: 'Schedule Out of Date', test: /schedule may be out of date/i },

  // Reviews
  { label: 'Low Review', test: /^low review/i },
  { label: 'New Review', test: /^new review:/i },

  // A subcontractor's portal message is just "Company: their words", so it
  // can only be picked out after everything else has had its turn.
  { label: 'Sub Message', test: /^[^:.]{2,80}(, (LLC|Inc\.?))?: / },
];

export const NOTIFICATION_LABELS = PATTERNS.map(p => p.label);

export function categorizeNotification(message) {
  if (!message) return 'Update';
  const hit = PATTERNS.find(p => p.test.test(message));
  return hit ? hit.label : 'Update';
}

// Who an alert is about and a few words more, for the closed row of an alert
// that has no job to name it. Anything unrecognised shows its own message.
const SUMMARIES = [
  [/^(.+?) (?:accepted|turned down) the suggested time of (.+)$/s, m => [m[1], m[2]]],
  [/^(.+?) requested a schedule event for ([^:]+): (.+)$/s, m => [m[1], `${m[2]}: ${m[3]}`]],
  [/^(.+?) submitted their subcontractor application/, m => [m[1]]],
  [/^Website chat needs a person: ([^,.]+)(?:, (.+?))?\.+ (?:Call|[Ee]mail) /s, m => [m[1], m[2]]],
  [/^New website consultation request from (.+?) — (.+? project)\b/, m => [m[1], m[2]]],
  [/^Consultation booked by the website chat: ([^,]+), (.+?\.)(?: |$)/, m => [m[1], m[2].replace(/\.$/, '')]],
  [/^(.+?) uploaded an? (.+) for review(?: \(sent by their insurance agent\))?\.$/, m => [m[1], m[2]]],
  [/^(.+?) has all documents on file/, m => [m[1]]],
  [/^(.+?) still has documents outstanding[^:]*: (.+?)\.$/s, m => [m[1], m[2]]],
  [/^(.+?) signed the subcontractor agreement/, m => [m[1]]],
  [/^(.+?) says they do not hold a trade license/, m => [m[1]]],
  [/^(.+?) marked themselves unavailable (.+)$/s, m => [m[1], m[2]]],
  // "Company: words", used by document expiry notices and portal messages.
  [/^([^:.]{2,80}(?:, (?:LLC|Inc\.?))?): (.+)$/s, m => [m[1], m[2].replace(/\.$/, '')]],
];

export function summarizeNotification(message) {
  const text = String(message || '').trim();
  const label = categorizeNotification(text);
  for (const [test, pick] of SUMMARIES) {
    // The catch-all shape only means "who: what" for these two kinds.
    if (test === SUMMARIES[SUMMARIES.length - 1][0] && !/^(Sub Message|Sub Document Expir)/.test(label)) continue;
    const m = text.match(test);
    if (m) {
      const [who, detail] = pick(m);
      return { who: who.trim(), detail: (detail || '').trim() };
    }
  }
  return { who: '', detail: text };
}
