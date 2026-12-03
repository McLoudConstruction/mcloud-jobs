// How to greet someone. A first name is used only when it was stored as one.
// A full name is never split to guess it.
export function greetName(first, full, fallback = 'there') {
  return String(first || '').trim() || String(full || '').trim() || fallback;
}

// jobs.client_first_name is filled from the linked contact (migration 193).
export function jobGreeting(job, fallback = 'there') {
  return greetName(job?.client_first_name, job?.customer_contact || job?.customer_name, fallback);
}

// Where a commercial job is, to show beside the company name: the project
// address, or the property name until an address is saved. Empty for
// residential jobs.
export function companyPlace(job) {
  if (job?.project_type !== 'commercial') return '';
  return String(job.project_address || '').trim() || String(job.property_name || '').trim();
}
