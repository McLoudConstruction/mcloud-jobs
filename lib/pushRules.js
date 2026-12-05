// Who gets a push and what it says. No imports, so it can be tested directly.

// The server posts to whatever address a device registers, so only the real
// browser push services are accepted.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];

export function isPushEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && PUSH_HOSTS.some(h => h.test(url.hostname));
  } catch {
    return false;
  }
}

export function readSubscription(input) {
  const endpoint = input?.endpoint;
  const p256dh = input?.keys?.p256dh;
  const auth = input?.keys?.auth;
  const key = v => typeof v === 'string' && v.length > 0 && v.length <= 200;
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !isPushEndpoint(endpoint) || !key(p256dh) || !key(auth)) return null;
  return { endpoint, p256dh, auth };
}

// Crew logins only hear about the things they can open. Anything about money,
// bids or company documents goes to an Owner or Manager.
const CREW_CATEGORIES = ['message', 'schedule_change', 'punch_assigned', 'punch_final', 'punch_schedule_request'];

export function subRoleGets(role, category) {
  return role === 'admin' || CREW_CATEGORIES.includes(category);
}

const clip = text => (text.length > 240 ? `${text.slice(0, 237)}...` : text);

export function staffPayload(row, jobNumber) {
  return {
    title: jobNumber ? `Project #${jobNumber}` : 'McLoud Jobs',
    body: clip(row.message),
    url: row.job_id ? `/jobs/${row.job_id}` : '/notifications',
    tag: row.id,
  };
}

export function subPayload(row) {
  const inside = row.link_path?.startsWith('/sub-portal/');
  const body = row.category === 'message' ? 'You have a new message.' : row.message;
  return { title: 'McLoud Construction', body: clip(body), url: inside ? row.link_path : '/sub-portal/notifications', tag: row.id };
}
