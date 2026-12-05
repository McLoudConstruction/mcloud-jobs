'use client';
// Face ID or fingerprint for the phone lock. It only opens the cover over a
// session that is already on this phone, so it is checked on the phone and
// works without a signal. It is separate from the portal's sign in passkeys.
const key = uid => `mc-unlock-${uid}`;
const random = () => crypto.getRandomValues(new Uint8Array(32));
const toText = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const toBytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

export async function deviceUnlockAvailable() {
  try { return !!(await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
}
export function hasDeviceUnlock(uid) {
  try { return !!localStorage.getItem(key(uid)); } catch { return false; }
}
export async function setUpDeviceUnlock(uid, email) {
  const made = await navigator.credentials.create({ publicKey: {
    challenge: random(),
    rp: { name: 'McLoud Jobs' },
    user: { id: new TextEncoder().encode(`lock:${uid}`), name: `${email} (phone lock)`, displayName: 'McLoud Jobs phone lock' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
    timeout: 60000,
  } });
  localStorage.setItem(key(uid), toText(made.rawId));
}
export async function unlockWithDevice(uid) {
  const got = await navigator.credentials.get({ publicKey: {
    challenge: random(),
    allowCredentials: [{ type: 'public-key', id: toBytes(localStorage.getItem(key(uid))), transports: ['internal'] }],
    userVerification: 'required',
    timeout: 60000,
  } });
  // Bit 3 of the flags byte says the person was actually verified.
  if (!(new Uint8Array(got.response.authenticatorData)[32] & 0x04)) throw new Error('Not verified.');
}
