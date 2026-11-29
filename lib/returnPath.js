// Remembers where a customer was headed while they sign in, so a bookmark or
// shared estimate link lands on the same page afterward. Kept in the browser:
// the sign in link itself is unchanged.
const KEY = 'mcloud-return-to';
const LIFETIME_MS = 2 * 60 * 60 * 1000;

// Only pages inside this site that customers use.
export function safeReturnPath(path) {
  const text = String(path || '');
  if (!/^\/(jobs|customerportal)\/[A-Za-z0-9\-_/]*(\?[A-Za-z0-9\-_=&%.]*)?(#[A-Za-z0-9\-_]*)?$/.test(text)) return null;
  return text.includes('//') ? null : text;
}

export function saveReturnPath(path, store = globalThis.localStorage, now = Date.now()) {
  const safe = safeReturnPath(path);
  if (!safe) return;
  try { store.setItem(KEY, JSON.stringify({ path: safe, at: now })); } catch { /* private browsing */ }
}

// Reads it once.
export function takeReturnPath(store = globalThis.localStorage, now = Date.now()) {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    store.removeItem(KEY);
    const { path, at } = JSON.parse(raw);
    return now - at < LIFETIME_MS ? safeReturnPath(path) : null;
  } catch { return null; }
}
