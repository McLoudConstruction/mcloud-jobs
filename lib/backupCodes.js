// One time codes that turn two step verification off when the phone with the
// authenticator app is gone. Server only: the rules live here, the database
// keeps hashes.
import { createHash, randomInt } from 'node:crypto';
import { verifiedApps } from './twoStep.js';

export const CODE_COUNT = 10;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // nothing that looks like 0, 1, O or I
const FRESH_CODE_SECONDS = 10 * 60;
const EMAIL_LINK_SECONDS = 60 * 60;

export function newCode() {
  const text = Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  return `${text.slice(0, 5)}-${text.slice(5)}`;
}

export const normalizeCode = value => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const hashCode = value => createHash('sha256').update(normalizeCode(value)).digest('hex');

// Only call with a token Supabase has already accepted.
export function tokenClaims(token) {
  try { return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8')); } catch { return {}; }
}

const recent = (claims, methods, seconds, now) =>
  (claims.amr || []).some(a => methods.includes(a.method) && now / 1000 - a.timestamp < seconds);

export const enteredCodeLately = (claims, now = Date.now()) => claims.aal === 'aal2' && recent(claims, ['totp'], FRESH_CODE_SECONDS, now);
export const cameFromEmailLink = (claims, now = Date.now()) => recent(claims, ['otp', 'recovery', 'magiclink'], EMAIL_LINK_SECONDS, now);

const refuse = (status, error) => ({ status, body: { error } });
const done = body => ({ status: 200, body });
const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

export async function handleBackupCodes({ service, user, token, action, code, password, passwordIsRight, now = Date.now() }) {
  const staff = check(await service.from('staff_users').select('status').eq('id', user.id).maybeSingle());
  if (!staff || staff.status === 'disabled') return refuse(403, 'Only staff logins have backup codes.');
  const on = verifiedApps(user).length > 0;
  const mine = () => service.from('staff_backup_codes');

  if (action === 'status') {
    const rows = check(await mine().select('id').eq('user_id', user.id).is('used_at', null));
    return done({ remaining: on ? rows.length : 0 });
  }

  if (action === 'generate') {
    if (!on) return refuse(400, 'Turn on two step verification first.');
    if (!enteredCodeLately(tokenClaims(token), now)) return refuse(403, 'Enter a code from your authenticator app first.');
    const codes = Array.from({ length: CODE_COUNT }, newCode);
    check(await mine().delete().eq('user_id', user.id));
    check(await mine().insert(codes.map(c => ({ user_id: user.id, code_hash: hashCode(c) }))));
    return done({ codes });
  }

  if (action === 'clear') {
    if (on) return refuse(400, 'Two step verification is still on.');
    check(await mine().delete().eq('user_id', user.id));
    return done({ ok: true });
  }

  if (action === 'use') {
    if (!on) return refuse(400, 'Two step verification is not on.');
    const wrong = 'That backup code is not right or was already used.';
    if (normalizeCode(code).length !== 10) return refuse(403, wrong);
    // The code is looked up first, so this cannot be used to try passwords.
    const found = check(await mine().select('id').eq('user_id', user.id).eq('code_hash', hashCode(code)).is('used_at', null));
    if (!found.length) return refuse(403, wrong);
    // A code is never enough alone: it takes the password, or the emailed reset link.
    if (password) {
      try { await passwordIsRight(user.email, password); }
      catch (err) { return refuse(403, err?.status === 400 ? 'Your current password is not right.' : 'Could not check your password. Try again.'); }
    } else if (!cameFromEmailLink(tokenClaims(token), now)) {
      return refuse(403, 'Enter your current password.');
    }
    const claimed = check(await mine().update({ used_at: new Date(now).toISOString() }).eq('id', found[0].id).is('used_at', null).select('id'));
    if (!claimed.length) return refuse(403, wrong);
    for (const app of user.factors || []) {
      const { error } = await service.auth.admin.mfa.deleteFactor({ id: app.id, userId: user.id });
      if (error) {
        await mine().update({ used_at: null }).eq('id', found[0].id);
        throw new Error(error.message);
      }
    }
    check(await mine().delete().eq('user_id', user.id));
    return done({ ok: true });
  }

  return refuse(400, 'Not a valid action.');
}
