// Server only. Sends web push to staff and subcontractor devices.
import webpush from 'web-push';
import { staffPayload, subPayload, subRoleGets, isPushEndpoint } from './pushRules';

export function pushConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: process.env.VAPID_SUBJECT || 'mailto:info@mcloudconstruction.com' };
}

// Delivers one payload to a list of saved devices and forgets the dead ones.
export async function sendToDevices(admin, devices, payload) {
  const config = pushConfig();
  if (!config || !devices.length) return { sent: 0, failed: 0 };
  const options = { vapidDetails: config, TTL: 60 * 60 * 24, timeout: 5000 };
  const dead = [];
  let sent = 0;
  let failed = 0;
  await Promise.all(devices.map(async device => {
    if (!isPushEndpoint(device.endpoint)) return;
    try {
      await webpush.sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, JSON.stringify(payload), options);
      sent += 1;
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) dead.push(device.id);
      else { failed += 1; console.error('Push failed:', err.statusCode || '', err.message); }
    }
  }));
  if (dead.length) await admin.from('push_subscriptions').delete().in('id', dead);
  return { sent, failed };
}

async function must(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

// Both senders read the saved notification by id, so a push only ever carries
// words that are really in the database. Neither one throws: a push problem
// must never stop the email that follows it.
export async function pushStaffNotification(admin, id) {
  try {
    if (!pushConfig() || !id) return;
    const row = await must(admin.from('notifications').select('id, message, job_id').eq('id', id).maybeSingle());
    if (!row) return;
    const devices = await must(admin.from('push_subscriptions').select('*').eq('audience', 'staff'));
    if (!devices.length) return;
    const staff = await must(admin.from('staff_users').select('id, status').in('id', devices.map(d => d.user_id)));
    const active = new Set(staff.filter(s => s.status !== 'disabled').map(s => s.id));
    let jobNumber = null;
    if (row.job_id) jobNumber = (await must(admin.from('jobs').select('project_number').eq('id', row.job_id).maybeSingle()))?.project_number || null;
    await sendToDevices(admin, devices.filter(d => active.has(d.user_id)), staffPayload(row, jobNumber));
  } catch (err) {
    console.error('Staff push failed:', err.message);
  }
}

export async function pushSubNotification(admin, id) {
  try {
    if (!pushConfig() || !id) return;
    const row = await must(admin.from('portal_notifications').select('id, recipient_kind, company_id, category, message, link_path').eq('id', id).maybeSingle());
    if (!row || row.recipient_kind !== 'subcontractor') return;
    const roster = await must(admin.from('sub_portal_users').select('email, role').eq('company_id', row.company_id));
    const emails = roster.filter(r => subRoleGets(r.role, row.category)).map(r => r.email.trim().toLowerCase());
    if (!emails.length) return;
    const devices = await must(admin.from('push_subscriptions').select('*').eq('audience', 'sub').in('email', emails));
    await sendToDevices(admin, devices, subPayload(row));
  } catch (err) {
    console.error('Sub push failed:', err.message);
  }
}
