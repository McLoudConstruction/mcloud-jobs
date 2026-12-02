// Shared helpers for the passkey routes. Server only.
import { createClient } from '@supabase/supabase-js';

export const RP_NAME = 'McLoud Construction';
export const CHALLENGE_COOKIE = 'pk_ch';

export const serviceClient = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// Relying party comes from the real site address, so a look-alike host cannot
// start a ceremony. Localhost is allowed for development.
export function relyingParty(request) {
  const site = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
  const siteUrl = new URL(site);
  const origin = request.headers.get('origin');
  const reqHost = origin ? new URL(origin).hostname : siteUrl.hostname;
  const ok = reqHost === siteUrl.hostname || reqHost === 'localhost';
  if (!ok) return null;
  return { rpID: reqHost, origin: origin || siteUrl.origin };
}

export async function userFromBearer(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await serviceClient().auth.getUser(token);
  return error ? null : data.user;
}

export async function saveChallenge({ challenge, userId = null, kind }) {
  const { data, error } = await serviceClient().from('portal_webauthn_challenges').insert({ challenge, user_id: userId, kind }).select('id').single();
  if (error) throw error;
  return data.id;
}

export function challengeCookie(id) {
  return `${CHALLENGE_COOKIE}=${id}; HttpOnly; Secure; SameSite=Strict; Path=/api/portal/webauthn; Max-Age=300`;
}

// One use only: the row is deleted as it is read.
export async function takeChallenge(request, kind) {
  const m = (request.headers.get('cookie') || '').match(new RegExp(`${CHALLENGE_COOKIE}=([0-9a-f-]{36})`));
  if (!m) return null;
  const db = serviceClient();
  const { data } = await db.from('portal_webauthn_challenges').delete().eq('id', m[1]).eq('kind', kind).gt('expires_at', new Date().toISOString()).select('challenge, user_id').maybeSingle();
  return data || null;
}

export function deviceName(userAgent = '') {
  if (/iPhone/i.test(userAgent)) return 'iPhone';
  if (/iPad/i.test(userAgent)) return 'iPad';
  if (/Android/i.test(userAgent)) return 'Android phone';
  if (/Macintosh/i.test(userAgent)) return 'Mac';
  if (/Windows/i.test(userAgent)) return 'Windows PC';
  return 'This device';
}
