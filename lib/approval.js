// Estimate approval, as the screens need it. The database does the recording
// (migration 187); this only reads it.

// The stored job and price to show for an approved estimate.
export function approvedSource(job, approval) {
  const record = approval?.record || {};
  return {
    proposal: null,
    contractPrice: Number(approval.total),
    job: {
      ...job,
      scope_items: record.scope_items || job.scope_items,
      additional_terms: record.additional_terms ?? job.additional_terms,
      payment_terms: approval.payment_terms,
      estimate_groups_submitted_at: approval.approved_at,
      estimate_date: record.viewed_date || job.estimate_date,
      contract_finalized_at: null,
      contract_signatures: {},
    },
  };
}

// Which way forward this customer has.
//   approved   already approved: deposit, then contract
//   approve    sign to approve
//   unsent     staff have not sent it yet
//   unpriced   no price yet
//   expired    past its valid date
//   selections sent before approvals existed: submit picks, then contract
//   contract   sent before approvals existed, nothing left to pick
export function approvalStage({ doc, job, approval }) {
  if (approval) return 'approved';
  if (!doc.priced) return 'unpriced';
  if (job.estimate_approval_required) {
    if (!doc.sent) return 'unsent';
    if (doc.daysLeft !== null && doc.daysLeft < 0) return 'expired';
    return 'approve';
  }
  if (doc.proposalId) return 'saved';
  return doc.open && (doc.choices.length > 0 || doc.options.length > 0) ? 'selections' : 'contract';
}
