// A scope line: { id, text, detail?, note?, amount?, change_type?,
// compare_key?, swatch_label? }. "text" is the short line everyone already
// reads; the rest is optional.
const OPTIONAL_TEXT = ['detail', 'note', 'change_type', 'compare_key', 'swatch_label', 'group_id'];

export function newLineId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // Older mobile browsers on a plain http address.
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}

export function parseAmount(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function cleanLine(raw) {
  const line = typeof raw === 'string' ? { text: raw } : { ...(raw || {}) };
  line.text = String(line.text || '');
  for (const key of OPTIONAL_TEXT) {
    if (line[key] === null || line[key] === undefined || String(line[key]).trim() === '') delete line[key];
  }
  const amount = parseAmount(line.amount);
  if (amount === null) delete line.amount; else line.amount = amount;
  return line;
}

// Every line gets an id and keeps it. A repeated id gets a new one.
export function withLineIds(items, makeId = newLineId) {
  const seen = new Set();
  return (items || []).map(raw => {
    const line = cleanLine(raw);
    if (!line.id || seen.has(line.id)) line.id = makeId();
    seen.add(line.id);
    return line;
  });
}

// What gets saved: blank lines dropped, ids and extra fields kept.
export function linesForSave(items, makeId = newLineId) {
  return withLineIds((items || []).filter(i => String(typeof i === 'string' ? i : i?.text || '').trim()), makeId);
}

// Adds new lines (strings or objects) after the ones already there.
export function appendLines(existing, additions, makeId = newLineId) {
  const kept = (existing || []).filter(i => String(i?.text || '').trim());
  return withLineIds([...kept, ...(additions || [])], makeId);
}

// Lines copied from a kit are new lines, so they get new ids.
export function freshLines(items, makeId = newLineId) {
  return (items || []).map(raw => {
    const line = cleanLine(raw);
    delete line.group_id;
    return { ...line, id: makeId() };
  }).filter(l => l.text.trim());
}
