// How to greet someone. A first name is used only when it was stored as one.
// A full name is never split to guess it.
export function greetName(first, full, fallback = 'there') {
  return String(first || '').trim() || String(full || '').trim() || fallback;
}

// jobs.client_first_name is filled from the linked contact (migration 193).
export function jobGreeting(job, fallback = 'there') {
  return greetName(job?.client_first_name, job?.customer_contact || job?.customer_name, fallback);
}
