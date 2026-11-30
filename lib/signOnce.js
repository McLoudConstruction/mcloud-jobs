// One signature: the customer reads the contract (with the Notice to Owner in
// it) and signs once. That signature approves the estimate and signs the
// contract. The database does the recording (migration 199).

// Whether this estimate can be signed from the screen showing it.
export function canSignOnce({ enabled, doc }) {
  if (!enabled || !doc?.priced || !doc.sent || doc.clientContract) return false;
  if (doc.daysLeft !== null && doc.daysLeft < 0) return false;
  if (doc.submitted) return false;
  return !!(doc.open || doc.proposalId);
}

// The picks travel to the signing page in the address.
export function signQuery({ choiceId, optionIds }) {
  const q = new URLSearchParams();
  if (choiceId) q.set('choice', choiceId);
  if (optionIds) q.set('options', optionIds.join(','));
  const text = q.toString();
  return text ? `?${text}` : '';
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId = value => ID.test(String(value || ''));

export function readPicks(search) {
  const q = new URLSearchParams(search || '');
  const choice = q.get('choice');
  const options = q.has('options') ? q.get('options').split(',').filter(isId) : null;
  return { choiceId: isId(choice) ? choice : null, optionIds: options };
}

// j***@example.com
export function maskEmail(email) {
  const [name, domain] = String(email || '').split('@');
  return domain ? `${name.slice(0, 1)}***@${domain}` : 'your email';
}
