// Staff sign in time limits. Pure rules here so they can be tested; the screen
// that enforces them is components/SessionGuard.js.
export const SIGN_OUT_AFTER = 12 * 60 * 60 * 1000;
export const PHONE_LOCK_AFTER = 5 * 60 * 1000;

// record: { uid, at, locked } kept on the device. `at` is the last real use.
// signedAt is when this session was signed in, so a fresh sign in always
// counts, even if an old record is still lying around.
export function judge({ now, record, uid, signedAt = 0, phone }) {
  const mine = record && record.uid === uid ? record : null;
  if (!mine) return { action: 'ok', record: { uid, at: now, locked: false } };
  const fresh = signedAt > mine.at;
  const at = fresh ? signedAt : mine.at;
  const locked = fresh ? false : !!mine.locked;
  const idle = now - at;
  if (idle >= SIGN_OUT_AFTER) return { action: 'signout', record: null };
  if (locked || (phone && idle >= PHONE_LOCK_AFTER)) return { action: 'lock', record: { uid, at, locked: true } };
  return { action: 'ok', record: { uid, at, locked: false } };
}

// When this particular session signed in, read from its access token. (The
// user record's last sign in is shared by every device, so it cannot be used.)
export function sessionSignedAt(accessToken) {
  try {
    const part = accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4)));
    return Math.max(0, ...(claims.amr || []).map(a => Number(a.timestamp) || 0)) * 1000;
  } catch {
    return 0;
  }
}

export const isPhone = w => !!w?.matchMedia?.('(pointer: coarse)').matches && Math.min(w.screen.width, w.screen.height) < 600;
