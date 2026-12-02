// Messages are always about something. Group them into threads by what they
// are pinned to; messages with no pin share one "General" thread.
const keyOf = m => (m.context_kind && m.context_id ? `${m.context_kind}:${m.context_id}` : 'general');

// [{ key, label, context, messages (oldest first), lastAt, unread }] newest thread first
export function buildThreads(rows = []) {
  const map = new Map();
  for (const m of rows) {
    const key = keyOf(m);
    if (!map.has(key)) map.set(key, { key, label: key === 'general' ? 'General' : (m.context_label || 'About your project'), context: key === 'general' ? null : { kind: m.context_kind, id: m.context_id, label: m.context_label }, messages: [], lastAt: '', unread: 0 });
    const t = map.get(key);
    t.messages.push(m);
    if (String(m.created_at) > t.lastAt) t.lastAt = String(m.created_at);
    if (m.sender === 'admin' && !m.customer_read_at) t.unread += 1;
    if (key !== 'general' && m.context_label) t.label = m.context_label;
  }
  const threads = [...map.values()];
  threads.forEach(t => t.messages.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))));
  return threads.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}
export const unreadCount = threads => threads.reduce((n, t) => n + t.unread, 0);
