// Groups messages about one line, Choice or Option.
export function threadsByItem(messages) {
  const threads = {};
  for (const m of messages || []) {
    if (!m.context_id) continue;
    (threads[m.context_id] = threads[m.context_id] || []).push(m);
  }
  for (const list of Object.values(threads)) list.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  return threads;
}

export function authorLabel(message) {
  if (message.sender === 'admin') return 'McLoud Construction';
  return message.author_name || 'Customer';
}

// The fields a public family page is allowed to see.
export function publicMessage(m) {
  return { id: m.id, context_id: m.context_id, sender: m.sender, author_name: m.author_name || null, message: m.message, created_at: m.created_at };
}

export const MESSAGE_LIMIT = 1000;

// Checks a comment typed on a family link. Returns { value } or { error }.
export function checkFamilyComment(body) {
  const name = String(body?.name || '').trim().slice(0, 80);
  const message = String(body?.message || '').trim();
  const kind = body?.context?.kind;
  const id = String(body?.context?.id || '').trim();
  if (!name) return { error: 'Add your name.' };
  if (!message) return { error: 'Write a comment first.' };
  if (message.length > MESSAGE_LIMIT) return { error: `Keep it under ${MESSAGE_LIMIT} characters.` };
  if (!['line', 'choice', 'option'].includes(kind) || !id || id.length > 80) return { error: 'That item could not be found.' };
  return { value: { name, message, kind, id } };
}

// Finds an item on the estimate, so the stored label is ours, not the visitor's.
export function findItem(doc, kind, id) {
  if (kind === 'choice') {
    const c = doc.choices.find(x => x.id === id);
    return c ? `${c.tag}${c.name ? `: ${c.name}` : ''}` : null;
  }
  if (kind === 'option') return doc.options.find(x => x.id === id)?.label || null;
  const lines = [...doc.baseLines, ...doc.choices.flatMap(c => c.lines), ...doc.options.flatMap(o => o.lines), ...(doc.generalConditions?.lines || [])];
  return lines.find(l => l.id === id)?.text || null;
}
