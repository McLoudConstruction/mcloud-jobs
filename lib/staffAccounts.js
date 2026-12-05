// Creating the login behind a staff account.
//
// A staff account is two records: a Supabase login (auth.users) and a
// staff_users row. The Staff Accounts list only shows the second, so a login
// can exist for an email that appears nowhere on that screen: a customer or
// subcontractor portal login, or one left behind by an earlier attempt that
// failed partway. This module reuses such a login instead of refusing it.

import { verifiedApps } from './twoStep.js';

const ALREADY_EXISTS = /already\s+(?:been\s+)?registered|already exists/i;

export function isAlreadyExistsError(error) {
  return ALREADY_EXISTS.test(error?.message || '');
}

// ilike treats % and _ as wildcards, and _ is common in email addresses.
function exactPattern(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

async function portalUses(service, email) {
  const [customer, sub] = await Promise.all([
    service.from('portal_accounts').select('id').ilike('email', exactPattern(email)).limit(1),
    service.from('sub_portal_users').select('id').ilike('email', exactPattern(email)).limit(1),
  ]);
  const uses = [];
  if (customer.data?.length) uses.push('customer portal');
  if (sub.data?.length) uses.push('subcontractor portal');
  return uses;
}

// Returns one of:
//   { ok: true, userId, isNew, actionLink }
//   { ok: false, status, error, needsConfirm }
export async function prepareStaffLogin(service, { email, fullName, method, tempPassword, redirectTo, confirmExisting, randomPassword }) {
  const { data: staffRows, error: staffError } = await service.from('staff_users').select('full_name, status').ilike('email', exactPattern(email)).limit(1);
  if (staffError) return { ok: false, status: 500, error: staffError.message };
  if (staffRows?.length) {
    return { ok: false, status: 409, error: `${staffRows[0].full_name} already has a staff account with that email (status: ${staffRows[0].status}). Change it in the list instead.` };
  }

  const { data: existingId, error: lookupError } = await service.rpc('get_user_id_by_email', { lookup_email: email });
  if (lookupError) return { ok: false, status: 500, error: `Could not check for an existing login: ${lookupError.message}` };

  if (!existingId) {
    if (method === 'temp_password') {
      const { data, error } = await service.auth.admin.createUser({
        email,
        password: tempPassword,
        email_confirm: true,
        app_metadata: { role: 'admin' },
        user_metadata: { full_name: fullName },
      });
      if (error) return { ok: false, status: 500, error: error.message };
      return { ok: true, userId: data.user.id, isNew: true, actionLink: null };
    }
    const { data, error } = await service.auth.admin.generateLink({
      type: 'invite',
      email,
      options: { redirectTo, data: { full_name: fullName } },
    });
    if (error) return { ok: false, status: 500, error: error.message };
    const userId = data.user.id;
    const { error: roleError } = await service.auth.admin.updateUserById(userId, { app_metadata: { role: 'admin' } });
    if (roleError) {
      await service.auth.admin.deleteUser(userId);
      return { ok: false, status: 500, error: roleError.message };
    }
    return { ok: true, userId, isNew: true, actionLink: data.properties.action_link };
  }

  // A login already exists. Only this server can set the admin flag, so a
  // login carrying it with no portal use is a leftover staff attempt. Anything
  // else gets staff access only after the Owner confirms.
  const { data: found, error: getError } = await service.auth.admin.getUserById(existingId);
  if (getError || !found?.user) return { ok: false, status: 500, error: getError?.message || 'Could not read the existing login.' };

  // Adding staff replaces the password, which two step verification does not allow.
  if (verifiedApps(found.user).length) {
    return { ok: false, status: 409, error: `${email} uses two step verification, so its password cannot be replaced from here.` };
  }

  const uses = await portalUses(service, email);
  const leftover = found.user.app_metadata?.role === 'admin' && uses.length === 0;
  if (!leftover && !confirmExisting) {
    const what = uses.length ? `a ${uses.join(' and ')} login` : 'a login that is not on the staff list';
    return {
      ok: false,
      status: 409,
      needsConfirm: true,
      error: `${email} already has ${what}. Adding it as staff gives that login access to the staff side of McLoud Jobs and replaces its current password.`,
    };
  }

  // Always replace the password, so whoever set the old one does not carry
  // it into a staff account.
  const changes = {
    password: method === 'temp_password' ? tempPassword : randomPassword,
    app_metadata: { ...found.user.app_metadata, role: 'admin' },
    user_metadata: { ...found.user.user_metadata, full_name: fullName },
  };
  if (method === 'temp_password') changes.email_confirm = true;
  const { error: updateError } = await service.auth.admin.updateUserById(existingId, changes);
  if (updateError) return { ok: false, status: 500, error: updateError.message };

  if (method === 'temp_password') return { ok: true, userId: existingId, isNew: false, actionLink: null };

  const link = await staffSignInLink(service, { email, fullName, redirectTo });
  if (link.error) return { ok: false, status: 500, error: link.error };
  return { ok: true, userId: existingId, isNew: false, actionLink: link.actionLink };
}

// An invite link only works for a login that has never been confirmed.
// A confirmed one needs a recovery link.
export async function staffSignInLink(service, { email, fullName, redirectTo }) {
  let { data, error } = await service.auth.admin.generateLink({
    type: 'invite',
    email,
    options: { redirectTo, data: { full_name: fullName } },
  });
  if (error && isAlreadyExistsError(error)) {
    ({ data, error } = await service.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } }));
  }
  if (error) return { error: error.message };
  return { actionLink: data.properties.action_link };
}
