// What a customer is told about where their project stands. Internal CRM
// stages never reach the customer (portal-redesign-spec section 7).
import { relativeDay } from './portalRelative.js';

const HIDDEN = new Set(['new', 'inspected', 'lost']);

// job: a row from customer_portal_jobs() (start_date, contract_signed, stage).
export function customerStage(job, today) {
  if (!job || HIDDEN.has(job.stage)) return null;
  const signed = !!job.contract_signed;
  switch (job.stage) {
    case 'proposal_delivered': return 'Estimate ready';
    case 'approved':
    case 'scheduled': {
      if (!signed) return 'Contract next';
      if (job.start_date && today) return `Starts ${relativeDay(job.start_date, today).toLowerCase()}`;
      return 'Signed, start day coming';
    }
    case 'active': return 'Underway';
    case 'completed': return 'Finishing up';
    case 'invoiced': return 'Complete, final payment due';
    case 'paid': return 'Complete';
    default: return null;
  }
}

// Words that must never be shown to a customer, used by tests and a guard.
export const INTERNAL_WORDS = ['Closed Lost', 'proposal_delivered', 'inspected'];
