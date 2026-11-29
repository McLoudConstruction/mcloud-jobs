// Staff logins for bots. Supabase requires an email shaped login name, so a bot
// gets one on a subdomain that has no mailboxes. Nothing is ever sent to it.

export const BOT_LOGIN_DOMAIN = 'bots.mcloudconstruction.com';

export function isBotLogin(email) {
  return (email || '').trim().toLowerCase().endsWith(`@${BOT_LOGIN_DOMAIN}`);
}

// "Sales Bot" becomes sales-bot@bots.mcloudconstruction.com. Returns null when
// the name has no letters or numbers to build from.
export function botLoginFor(name) {
  const slug = (name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-+|-+$/g, '');
  return slug ? `${slug}@${BOT_LOGIN_DOMAIN}` : null;
}
