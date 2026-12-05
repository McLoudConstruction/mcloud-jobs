// Browser side of web push.
const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function keyBytes(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(window.atob(padded), c => c.charCodeAt(0));
}

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function registration() {
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

async function current() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

async function call(path, method, token, body) {
  const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Request failed (${res.status}).`);
}

// unconfigured | install | unsupported | blocked | off | on
export async function pushState(token) {
  if (!PUBLIC_KEY) return 'unconfigured';
  if (isIos() && !isInstalled()) return 'install';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const subscription = await current();
  if (!subscription || Notification.permission !== 'granted') return 'off';
  await call('/api/push', 'POST', token, { subscription: subscription.toJSON() });
  return 'on';
}

// Call straight from a tap: iPhones only ask for permission that way.
export async function enablePush(token) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  const reg = await registration();
  // Start fresh so a device made with an older key pair is replaced.
  await (await reg.pushManager.getSubscription())?.unsubscribe();
  const subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) });
  await call('/api/push', 'POST', token, { subscription: subscription.toJSON() });
  return 'on';
}

export async function disablePush(token) {
  const subscription = await current();
  if (subscription) {
    await call('/api/push', 'DELETE', token, { endpoint: subscription.endpoint });
    await subscription.unsubscribe();
  }
  return 'off';
}

export const testPush = token => call('/api/push/test', 'POST', token);

// On sign out, so the next person on this device gets nothing meant for the last.
export async function dropDevice() {
  try {
    if ('serviceWorker' in navigator) await (await current())?.unsubscribe();
  } catch { /* nothing to drop */ }
}
