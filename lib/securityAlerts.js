// Emails a staff member when their password, login email or two step setting
// changes. The database records the change (migration 228); this sends it.
import { brandEmail } from './brand/email.js';

const WHAT = {
  password_changed: ['Your McLoud Jobs password was changed', 'the password for your McLoud Jobs login was changed'],
  email_changed: ['Your McLoud Jobs login email was changed', 'the email address for your McLoud Jobs login was changed from this one'],
  app_added: ['An authenticator app was added to your McLoud Jobs login', 'an authenticator app was added to your McLoud Jobs login'],
  app_removed: ['An authenticator app was removed from your McLoud Jobs login', 'an authenticator app was removed from your McLoud Jobs login'],
};
const MAX_TRIES = 5;
const CLAIM_MS = 5 * 60 * 1000;

export function buildSecurityAlert({ kind, happened_at }, timeZone = 'America/Chicago') {
  const [subject, what] = WHAT[kind];
  const when = new Date(happened_at).toLocaleString('en-US', { timeZone, dateStyle: 'medium', timeStyle: 'short' });
  const { html, text } = brandEmail({
    paragraphs: [`On ${when} (Central time), ${what}.`, 'If that was you, there is nothing to do.', 'If it was not you, choose Forgot password on the sign in page right away and tell an owner.'],
    footnote: 'This alert is sent for every change and cannot be turned off.',
    signoff: '',
  });
  return { subject, html, text };
}

// Safe to call at any time and more than once: each change is claimed before it
// is sent.
export async function sendSecurityAlerts(db, send, now = Date.now()) {
  const since = new Date(now - 7 * 86400000).toISOString();
  const { data, error } = await db.from('security_events').select('*').is('sent_at', null).lt('attempts', MAX_TRIES).gt('happened_at', since).order('happened_at').limit(20);
  if (error) throw new Error(error.message);
  const result = { sent: 0, failed: 0 };
  for (const event of data || []) {
    if (event.claimed_at && now - new Date(event.claimed_at).getTime() < CLAIM_MS) continue;
    const { data: claimed } = await db.from('security_events')
      .update({ claimed_at: new Date(now).toISOString(), attempts: event.attempts + 1 })
      .eq('id', event.id).eq('attempts', event.attempts).is('sent_at', null).select('id');
    if (!claimed?.length) continue;
    try {
      await send({ to: event.email, ...buildSecurityAlert(event), sensitive: true, noInbox: true, category: 'staff_security' });
      await db.from('security_events').update({ sent_at: new Date().toISOString() }).eq('id', event.id);
      result.sent += 1;
    } catch (err) {
      console.error('Security alert failed:', err.message);
      await db.from('security_events').update({ claimed_at: null }).eq('id', event.id);
      result.failed += 1;
    }
  }
  return result;
}
