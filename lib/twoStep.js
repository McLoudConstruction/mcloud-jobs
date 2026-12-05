// Two step verification with an authenticator app. Supabase holds the secret and
// refuses a password or email change on an account that has it turned on unless
// a code was entered, so the rule does not depend on these screens.

export const MAX_APPS = 2; // the main one and a backup

export function cleanCode(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 6);
}

export function verifiedApps(user) {
  return (user?.factors || []).filter(f => f.factor_type === 'totp' && f.status === 'verified');
}

export async function loadApps(supabase) {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  return data.totp || [];
}

export function codeError(error) {
  const text = error?.message || '';
  if (/invalid totp|invalid.*code|verification failed/i.test(text)) return 'That code is not right. Wait for the next one in your authenticator app and try again.';
  if (/rate limit|too many/i.test(text)) return 'Too many tries. Wait a minute and try again.';
  return text || 'Could not check the code. Try again.';
}

// A code can come from any app that is set up, so each is tried in turn.
export async function enterCode(supabase, apps, code) {
  let last = null;
  for (const app of apps) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: app.id, code });
    if (!error) return;
    last = error;
  }
  throw new Error(codeError(last));
}

// Half finished setups are cleared first, or their names block the next try.
export async function startSetup(supabase, name) {
  const { data: listed, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) throw listError;
  for (const f of (listed.all || []).filter(x => x.status !== 'verified')) {
    await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: name, issuer: 'McLoud Jobs' });
  if (error) throw error;
  return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri };
}

export async function backupCodes(supabase, body) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch('/api/staff/backup-codes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || 'That did not work. Try again.');
  return out;
}
