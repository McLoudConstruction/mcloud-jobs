// Who counts as staff on the server. A staff_users row decides when there is
// one (so a disabled account is refused even if its login still carries the
// admin flag). Without a row, the admin flag the database policies use decides.
export function staffGate(user, staffRow) {
  if (!user) return false;
  if (staffRow) return staffRow.status === 'active';
  return user.app_metadata?.role === 'admin';
}
