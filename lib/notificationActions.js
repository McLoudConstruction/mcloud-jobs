// The one button that takes an alert to where it gets handled.
import { categorizeNotification, summarizeNotification } from './notificationCategory.js';
import { jobHref, appHref } from './links.js';

const JOB = {
  'Work Order Accepted': ['workOrders', 'Open work orders'],
  'Work Order Declined': ['workOrders', 'Open work orders'],
  'Field Progress': ['workOrders', 'Open work orders'],
  'Sub Invoice': ['workOrders', 'Open work orders'],
  'Compliance Override': ['workOrders', 'Open work orders'],
  'Customer Message': ['messages', 'Reply'],
  'Sub Message': ['messages', 'Open messages'],
  'Warranty Claim': ['warranty', 'Open warranty'],
  'Punch List Review': ['punchList', 'Open punch list'],
  'Punch Item Started': ['punchList', 'Open punch list'],
  'Punch Item Finished': ['punchList', 'Open punch list'],
  'Fix Confirmed': ['punchList', 'Open punch list'],
  'Fix Rejected': ['punchList', 'Open punch list'],
  'Selections Submitted': ['selections', 'Open selections'],
  'Selection Picked': ['selections', 'Open selections'],
  'Portal Invite Scheduled': ['portal', 'Open portal access'],
  'Email Not Sent': ['portal', 'Open portal access'],
  'Estimate Approved': ['proposals', 'Open estimate'],
  'Estimate Expired': ['proposals', 'Open estimate'],
  'Contract Signed': ['jobFinancials', 'Open money'],
  'Contract Submitted': ['proposals', 'Open contract'],
  'Payment Received': ['jobFinancials', 'Open money'],
  'Payment Failed': ['jobFinancials', 'Open money'],
  'Ready to Invoice': ['draws', 'Open invoicing'],
  'Over Budget': ['budget', 'Open budget'],
  'Lien Waiver Override': ['waivers', 'Open waivers'],
  'Lien Waiver Signed': ['waivers', 'Open waivers'],
  'Lien Waiver Question': ['waivers', 'Open waivers'],
  'Change Order Approved': ['changeOrders', 'Open change orders'],
  'Change Order Declined': ['changeOrders', 'Open change orders'],
  'Change Order Overdue': ['changeOrders', 'Open change orders'],
  'Schedule Out of Date': ['schedule', 'Open schedule'],
  'Customer Blackout Dates': ['schedule', 'Open schedule'],
};

const APP = {
  'Consultation Request': ['leads', 'Open leads'],
  'Consultation Booked': ['calendar', 'Open calendar'],
  'Website Chat': ['leads', 'Open leads'],
  'Sub Unavailable': ['calendar', 'Open calendar'],
  'Bid Received': ['rfps', 'Open bids'],
  'Bid Passed': ['rfps', 'Open bids'],
  'Bid Reconsidered': ['rfps', 'Open bids'],
  'New Review': ['reviews', 'Open reviews'],
  'Low Review': ['reviews', 'Open reviews'],
};

const COMPLIANCE = ['Sub Document to Review', 'Sub Document Expiring', 'Sub Document Expired', 'Sub Cleared', 'Sub Onboarding Stalled', 'Agreement Signed', 'License Not Held'];
const REQUESTS = ['Schedule Request', 'Time Accepted', 'Time Declined'];

// { label, href } to go somewhere, { label, review } to answer it in place, or null.
export function notificationAction(n) {
  const kind = categorizeNotification(n.message);
  if (REQUESTS.includes(kind)) {
    if (n.source_id) return { label: kind === 'Schedule Request' ? 'Review request' : 'View request', review: n.source_id };
    return { label: 'Open calendar', href: appHref('calendar') };
  }
  if (kind === 'Subcontractor Application') {
    return { label: 'Review application', href: `/subcontractors?applicant=${encodeURIComponent(summarizeNotification(n.message).who)}` };
  }
  if (COMPLIANCE.includes(kind)) return { label: 'Open compliance', href: '/subcontractors/compliance' };
  if (n.job_id) {
    const to = JOB[kind];
    return to ? { label: to[1], href: jobHref(n.job_id, to[0]) } : { label: 'View job', href: jobHref(n.job_id) };
  }
  if (kind === 'Sub Message') return { label: 'Open messages', href: '/messages' };
  const to = APP[kind];
  return to ? { label: to[1], href: appHref(to[0]) } : null;
}
