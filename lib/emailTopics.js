// The short label an Inbox conversation carries ("Estimate Sent", "RFP Sent")
// so staff can tell what a conversation is about without opening it. Sends
// pass their `category` (already threaded through every call site for the
// Communications Log); free-typed emails have no category and fall back to
// their own subject line, which is what the person typed as the topic.
const TOPICS = {
  proposal: 'Estimate Sent',
  estimate: 'Estimate Sent',
  contract: 'Contract Sent',
  invoice: 'Invoice Sent',
  'project update': 'Project Update Sent',
  'change order': 'Change Order Sent',
  'material selection': 'Material Selection Sent',
  material_selection: 'Material Selection Sent',
  work_order: 'Work Order Sent',
  subcontractor_work_order: 'Work Order Sent',
  rfp_sent: 'RFP Sent',
  rfp_reminder: 'RFP Reminder',
  rfp_awarded: 'RFP Awarded',
  portal_invite: 'Portal Invite Sent',
  review_request: 'Review Request',
  schedule_reminder: 'Schedule Reminder',
  schedule_change: 'Schedule Update',
  proposal_followup: 'Estimate Follow-up',
  estimate_expiring: 'Estimate Reminder',
  estimate_call: 'Call Booked',
  family_share: 'Estimate Shared with Family',
  payment_receipt: 'Receipt Sent',
  payment_failed: 'Payment Failed',
  punch_review: 'Punch List Review',
  punch_final: 'Final Punch List',
  punch_assigned: 'Punch Item Assigned',
  punch_update: 'Punch List Update',
  punch_schedule_request: 'Punch Items to Schedule',
  warranty_update: 'Warranty Update',
  lien_waiver_requested: 'Lien Waiver Requested',
  compliance_missing: 'Documents Needed',
  compliance_expiring: 'Document Expiring',
  coi_agent_request: 'Certificate Request',
  compliance_expired: 'Document Expired',
  compliance_reviewed: 'Compliance Document Reviewed',
  customer_change: 'Customer Change',
  weather: 'Weather Notice',
  subcontractor_invite: 'Sub Application Invite',
  sub_application_received: 'Sub Application Received',
  subcontractor_application_approved: 'Sub Application Approved',
  subcontractor_application_declined: 'Sub Application Declined',
  portal_magic_link: 'Portal Sign-in Link',
  staff_invite: 'Staff Sign-in Link',
  staff_password_reset: 'Staff Password Reset',
  opportunity_followup: 'Opportunity Follow-up',
};

// Returns the label for a send, or null when the subject itself should be
// the topic (the Inbox does that fallback so old rows work too).
export function topicFor(category) {
  return TOPICS[(category || '').toLowerCase()] || null;
}
