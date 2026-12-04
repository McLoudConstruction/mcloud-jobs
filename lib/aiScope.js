// Cleans what the model sends back for "Write with AI" and works out what it
// changes on the General Conditions checklist. Pure.

// Client copy never carries long dashes.
export const noDashes = value => String(value ?? '').replace(/\s*[–—]\s*/g, ', ').trim();

export function cleanDraft(raw, { trades = [], itemKeys = [] } = {}) {
  const known = new Set(itemKeys);
  const scopes = (Array.isArray(raw?.scopes) ? raw.scopes : []).slice(0, 12).map(s => ({
    title: noDashes(s?.title).slice(0, 80) || 'Scope',
    lines: (Array.isArray(s?.lines) ? s.lines : []).slice(0, 25)
      .map(l => (typeof l === 'string' ? { text: noDashes(l) } : { text: noDashes(l?.text), ...(noDashes(l?.detail) ? { detail: noDashes(l.detail) } : {}) }))
      .filter(l => l.text),
    actions: (Array.isArray(s?.trade_actions) ? s.trade_actions : []).slice(0, 80)
      .filter(a => String(a?.description || '').trim())
      .map(a => ({
        description: String(a.description).trim(),
        trade: trades.includes(a.trade) ? a.trade : 'Other',
        unit_label: String(a.unit_label || '').trim() || null,
        quantity: Number.isFinite(Number(a.quantity)) ? Number(a.quantity) : 1,
      })),
  })).filter(s => s.lines.length);
  const seen = new Set();
  const gc = (Array.isArray(raw?.general_conditions) ? raw.general_conditions : []).map(g => ({
    key: known.has(g?.key) ? g.key : null,
    label: noDashes(g?.label).slice(0, 60),
    why: noDashes(g?.why).slice(0, 160),
  })).filter(g => {
    const id = g.key || g.label.toLowerCase();
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  }).slice(0, 15);
  return { scopes, generalConditions: gc };
}

// Suggestions that would add something: not already checked on the estimate.
export function newSuggestions(suggestions, lines) {
  return (suggestions || []).filter(s => {
    const line = lines.find(l => (s.key ? l.key === s.key : l.label.toLowerCase() === s.label.toLowerCase()));
    return !line || !line.on;
  });
}

// The checklist with the accepted suggestions switched on. A new item is a
// flat charge with no cost, so it holds the estimate until one is typed.
export function applySuggestions(lines, accepted, stamp = Date.now()) {
  const out = lines.map(l => ({ ...l }));
  accepted.forEach((s, i) => {
    const line = out.find(l => (s.key ? l.key === s.key : l.label.toLowerCase() === s.label.toLowerCase()));
    if (line) line.on = true;
    else if (s.label) out.push({ key: `custom-${stamp}-${i}`, label: s.label, treatment: 'flat', on: true, qty: 1, unit_cost: null });
  });
  return out;
}
