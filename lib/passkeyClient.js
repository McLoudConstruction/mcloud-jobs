'use client';
// Browser side of passkeys. Every call has a plain fallback: the email link.
import { startRegistration, startAuthentication, browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { supabase } from './supabaseClient';

export const passkeysSupported = () => typeof window !== 'undefined' && browserSupportsWebAuthn();

async function post(path, body, token) {
  const res = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'That did not go through.');
  return data;
}

// Signed in already: add this device.
export async function addPasskey() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Please sign in first.');
  const options = await post('/api/portal/webauthn/register/options', null, session.access_token);
  const attestation = await startRegistration({ optionsJSON: options });
  await post('/api/portal/webauthn/register/verify', attestation, session.access_token);
}

// Signed out: use a passkey, then finish with the one-time token.
export async function signInWithPasskey() {
  const options = await post('/api/portal/webauthn/authenticate/options');
  const assertion = await startAuthentication({ optionsJSON: options });
  const { tokenHash } = await post('/api/portal/webauthn/authenticate/verify', assertion);
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
  if (error) throw new Error('That did not go through.');
}

export async function myPasskeys() {
  const { data } = await supabase.from('portal_webauthn_credentials').select('id, device_name, created_at, last_used_at').order('created_at');
  return data || [];
}
export const removePasskey = id => supabase.from('portal_webauthn_credentials').delete().eq('id', id);

export async function offerState(userId) {
  const [{ data: prefs }, { count }] = await Promise.all([
    supabase.from('portal_passkey_prefs').select('offer_seen_at, offer_dismissed_at').eq('user_id', userId).maybeSingle(),
    supabase.from('portal_webauthn_credentials').select('id', { count: 'exact', head: true }),
  ]);
  return { prefs: prefs || null, hasPasskey: (count || 0) > 0 };
}
export const recordOffer = (userId, patch) => supabase.from('portal_passkey_prefs').upsert({ user_id: userId, ...patch });
