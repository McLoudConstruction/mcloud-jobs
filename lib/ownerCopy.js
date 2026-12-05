// The owner is copied on the email the platform sends to other people. The
// address is the notification email in Settings, Email and alerts. Blank means no copy.
//
// Two kinds of mail are never copied: anything carrying a private sign in link
// or code (marked sensitive), and alerts already addressed to the office
// (marked noInbox).
const addresses = value => [value].flat().join(',').split(',')
  .map(v => (v.match(/<([^>]+)>/)?.[1] || v).trim().toLowerCase()).filter(Boolean);

export function ownerCopyFor({ to, sensitive, noInbox }, ownerEmail) {
  if (sensitive || noInbox) return null;
  // Someone already on the To line does not get a second one.
  const already = addresses(to);
  const copy = addresses(ownerEmail || '').filter(a => !already.includes(a));
  return copy.length ? copy : null;
}
