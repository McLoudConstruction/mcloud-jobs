// Who a subcontractor Owner/Manager may set a password for.
//
// The route that uses this holds the service key, so every rule is checked
// here against real rows. A roster is something a sub can add any address to,
// so being on the roster is not enough: the address must belong to nothing
// else in McLoud Jobs. Anything that cannot be checked is refused.

export const NOT_ALLOWED_ELSEWHERE =
  "That email is also used for another McLoud Jobs login, so its password can't be set here. They can use the email sign in link, or reset their own password.";

// ilike treats %, _ and (through the API) * as wildcards.
export function exactPattern(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

export function cleanEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (!email || email.includes('*') || /\s/.test(email) || !email.includes('@')) return null;
  return email;
}

const refuse = (status, error) => ({ ok: false, status, error });

async function rows(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data || [];
}

// Returns { ok: true, email, userId } (userId null when no login exists yet)
// or { ok: false, status, error }.
export async function checkTeammatePasswordTarget(service, { callerEmail, targetEmail }) {
  const caller = cleanEmail(callerEmail);
  const target = cleanEmail(targetEmail);
  if (!caller) return refuse(401, 'Could not verify your session. Try signing in again.');
  if (!target) return refuse(400, 'Enter a valid email address.');

  try {
    const callerRows = await rows(service.from('sub_portal_users').select('company_id, role').ilike('email', exactPattern(caller)));
    const mine = new Set(callerRows.filter(r => r.role === 'admin').map(r => r.company_id));
    if (!mine.size) return refuse(403, 'Only an Owner/Manager login can set passwords for teammates.');

    const targetRows = await rows(service.from('sub_portal_users').select('company_id').ilike('email', exactPattern(target)));
    if (!targetRows.some(r => mine.has(r.company_id))) return refuse(403, 'That login is not part of your team.');
    // A login shared with a company the caller does not run is not theirs to change.
    if (target !== caller && targetRows.some(r => !mine.has(r.company_id))) return refuse(403, NOT_ALLOWED_ELSEWHERE);

    const pattern = exactPattern(target);
    const others = await Promise.all([
      rows(service.from('staff_users').select('id').ilike('email', pattern).limit(1)),
      rows(service.from('portal_accounts').select('id').ilike('email', pattern).limit(1)),
      rows(service.from('job_portal_access').select('id').ilike('email', pattern).limit(1)),
      rows(service.from('jobs').select('id').ilike('customer_email', pattern).limit(1)),
      rows(service.from('jobs').select('id').ilike('billing_email', pattern).limit(1)),
    ]);
    if (others.some(found => found.length)) return refuse(403, NOT_ALLOWED_ELSEWHERE);

    const { data: userId, error: lookupError } = await service.rpc('get_user_id_by_email', { lookup_email: target });
    if (lookupError) throw new Error(lookupError.message);
    if (!userId) return { ok: true, email: target, userId: null };

    const { data: found, error: getError } = await service.auth.admin.getUserById(userId);
    if (getError || !found?.user) throw new Error(getError?.message || 'Could not read that login.');
    // Only this server can set a role on a login. A sub login never has one.
    if (found.user.app_metadata?.role) return refuse(403, NOT_ALLOWED_ELSEWHERE);
    return { ok: true, email: target, userId };
  } catch (err) {
    console.error('Teammate password check failed:', err.message);
    return refuse(500, 'Could not check that login, so nothing was changed. Try again.');
  }
}
