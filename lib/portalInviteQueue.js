// Holds the portal invite until the morning after signing (migration 208).
// Server only.
import { issuePortalInvite } from './portalInvite';
import { nextMorning, inviteWhenLabel, inviteHandled } from './portalInviteSchedule';

const MAX_TRIES = 5;
const CLAIM_MINUTES = 10;
const clean = email => String(email || '').trim().toLowerCase();
const note = (admin, jobId, message) => admin.from('notifications').insert({ job_id: jobId, message }).then(() => {}, () => {});

async function timezone(admin) {
  const { data } = await admin.from('app_settings').select('*').eq('id', 1).maybeSingle();
  return data?.timezone || 'America/Chicago';
}

// Returns { invite: 'active' | 'scheduled' | 'sent' | 'failed', when? }.
export async function queuePortalInvite(admin, { email, name, jobId, now = new Date() }) {
  const address = clean(email);
  const { data: account } = await admin.from('portal_accounts').select('*').eq('email', address).maybeSingle();
  if (account?.activated_at) return { invite: 'active' };

  const tz = await timezone(admin);
  const sendAt = nextMorning(now, tz);
  const { error } = await admin.from('portal_invite_queue').upsert({
    job_id: jobId, email: address, name: name || null, send_at: sendAt.toISOString(), created_at: now.toISOString(),
    sent_at: null, cancelled_at: null, claimed_at: null, attempts: 0, last_error: null,
  }, { onConflict: 'job_id,email' });
  if (!error) {
    const when = inviteWhenLabel(sendAt, tz);
    await note(admin, jobId, `The portal invite goes to ${address} at ${when}. To send it sooner, use Portal Access on the job.`);
    return { invite: 'scheduled', when };
  }

  // Nothing to hold it in (migration 208 not run), so send it now.
  console.error('portal invite queue:', error.message);
  const sent = await issuePortalInvite({ email: address, customerName: name, jobId });
  if (!sent.success) await note(admin, jobId, 'The contract was signed, but the portal invite did not send. Send it from the contact.');
  return { invite: sent.alreadyActivated ? 'active' : sent.success ? 'sent' : 'failed' };
}

// The label for an invite still waiting on this job, or null.
export async function pendingInviteLabel(admin, jobId) {
  const { data, error } = await admin.from('portal_invite_queue').select('send_at')
    .eq('job_id', jobId).is('sent_at', null).is('cancelled_at', null).gt('send_at', new Date().toISOString())
    .order('send_at', { ascending: true }).limit(1);
  if (error || !data?.length) return null;
  return inviteWhenLabel(data[0].send_at, await timezone(admin));
}

export async function sendDueInvites(admin, now = new Date()) {
  const result = { sent: 0, skipped: 0, errors: [] };
  const { data: due, error } = await admin.from('portal_invite_queue').select('*')
    .is('sent_at', null).is('cancelled_at', null).lt('attempts', MAX_TRIES)
    .lte('send_at', new Date(now.getTime() + 5 * 60000).toISOString());
  if (error) { result.errors.push(error.message); return result; }

  for (const row of due || []) {
    // Claimed first, so two overlapping runs cannot both send it.
    const stale = new Date(now.getTime() - CLAIM_MINUTES * 60000).toISOString();
    const { data: claimed } = await admin.from('portal_invite_queue').update({ claimed_at: now.toISOString() })
      .eq('id', row.id).is('sent_at', null).or(`claimed_at.is.null,claimed_at.lt."${stale}"`).select('id');
    if (!claimed?.length) continue;
    const set = patch => admin.from('portal_invite_queue').update(patch).eq('id', row.id);
    try {
      const { data: job } = await admin.from('jobs').select('*').eq('id', row.job_id).maybeSingle();
      if (!job || job.stage === 'lost') { await set({ cancelled_at: now.toISOString() }); result.skipped++; continue; }
      const { data: account } = await admin.from('portal_accounts').select('*').eq('email', row.email).maybeSingle();
      if (inviteHandled(account, row.created_at)) { await set({ sent_at: now.toISOString() }); result.skipped++; continue; }
      const sent = await issuePortalInvite({ email: row.email, customerName: row.name, jobId: row.job_id });
      if (!sent.success) throw new Error(sent.error || 'The invite did not send.');
      await set({ sent_at: now.toISOString(), last_error: null });
      await admin.from('job_portal_access').update({ invited_at: now.toISOString() }).eq('job_id', row.job_id).ilike('email', row.email.replace(/[\\%_]/g, '\\$&'));
      await admin.from('jobs').update({ portal_invited_at: now.toISOString() }).eq('id', row.job_id).is('portal_invited_at', null);
      result.sent++;
    } catch (err) {
      await set({ claimed_at: null, attempts: (row.attempts || 0) + 1, last_error: err.message });
      if (!row.attempts) await note(admin, row.job_id, `The scheduled portal invite to ${row.email} did not send. Send it from Portal Access on the job.`);
      result.errors.push(`Job ${row.job_id}: ${err.message}`);
    }
  }
  return result;
}
