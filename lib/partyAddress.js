// The address printed under the customer's name on a contract.
const text = v => String(v || '').trim();

export function composeBilling(job) {
  const street = [job.billing_street, job.billing_unit].map(text).filter(Boolean).join(' ');
  if (!street) return '';
  const region = [job.billing_state, job.billing_zip].map(text).filter(Boolean).join(' ');
  return [street, text(job.billing_city), region].filter(Boolean).join(', ');
}

// A homeowner with no separate billing address is at the jobsite. A commercial
// owner may be elsewhere, so nothing is assumed for them.
export function partyAddress(job) {
  return text(job.billing_address) || composeBilling(job)
    || (job.project_type === 'commercial' ? '' : text(job.project_address));
}
