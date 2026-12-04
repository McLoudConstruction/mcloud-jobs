// Estimates with several top level scopes. Pure functions, used by the builder,
// the customer estimate and the tests. The database applies the same pick rules
// (migration 222).
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const bySort = (a, b) => num(a.sort_order) - num(b.sort_order);
const scopeOf = r => r.scope_id ?? r.scopeId ?? null;

export const isScopes = job => job?.estimate_mode === 'scopes';

// Scopes in order, each with its ways of doing it and its add-ons, then the
// add-ons for the whole project. rows are estimate_groups without General Conditions.
export function scopeLayout(scopes, rows) {
  const options = [...(rows || [])].filter(r => !r.is_general_conditions).sort(bySort);
  const list = [...(scopes || [])].sort(bySort).map(scope => ({
    scope,
    choices: options.filter(r => scopeOf(r) === scope.id && r.role === 'choice'),
    addons: options.filter(r => scopeOf(r) === scope.id && r.role !== 'choice'),
  }));
  const known = new Set(list.map(l => l.scope.id));
  return { list, project: options.filter(r => !known.has(scopeOf(r))) };
}

export const orderedRows = layout => [...layout.list.flatMap(l => [...l.choices, ...l.addons]), ...layout.project];

// What a row is called outside its scope. Matches _estimate_pick_label.
export function pickLabel(layout, row) {
  const entry = layout.list.find(l => l.scope.id === scopeOf(row));
  if (!entry) return row.label || 'Add-on';
  if (row.role === 'choice' && entry.choices.length < 2) return entry.scope.label;
  return `${entry.scope.label}: ${row.label}`;
}

export const hasScopePick = (rows, ids) => (rows || []).some(r => r.role === 'choice' && (ids || []).includes(r.id));

// The picks after one tap: one way per scope, and add-ons leave with their scope.
export function applyPick(rows, ids, id, include) {
  const row = (rows || []).find(r => r.id === id);
  let next = (ids || []).filter(x => x !== id);
  if (!row) return include ? [...next, id] : next;
  const scope = scopeOf(row);
  const ways = (rows || []).filter(r => scope && scopeOf(r) === scope && r.role === 'choice').map(r => r.id);
  if (include) {
    if (scope && row.role === 'choice') next = next.filter(x => !ways.includes(x));
    else if (scope && !ways.some(w => next.includes(w))) return next;
    return [...next, id];
  }
  if (scope && row.role === 'choice' && !ways.some(w => next.includes(w))) {
    next = next.filter(x => scopeOf((rows || []).find(r => r.id === x) || {}) !== scope);
  }
  return next;
}

// What the builder totals while you work: every scope, at its pre selected or
// first way, plus the add-ons that start selected.
export function previewPicks(layout) {
  const ways = layout.list.map(l => (l.choices.find(c => c.included) || l.choices[0])?.id).filter(Boolean);
  const addons = [...layout.list.flatMap(l => l.addons), ...layout.project].filter(a => a.included).map(a => a.id);
  return [...ways, ...addons];
}

// Pre selected picks that make sense: nothing from a scope that is not picked.
export function keepable(rows, ids) {
  const wanted = new Set(ids || []);
  const find = id => (rows || []).find(r => r.id === id);
  const withWay = new Set((rows || []).filter(r => r.role === 'choice' && wanted.has(r.id)).map(scopeOf));
  return (ids || []).filter(id => { const r = find(id); return !r || !scopeOf(r) || r.role === 'choice' || withWay.has(scopeOf(r)); });
}

// What to save when "starts selected" is ticked or cleared in the builder.
// Turning off comes first: a scope can only have one way selected.
export function startPatches(rows, id, on) {
  const before = (rows || []).filter(r => r.included).map(r => r.id);
  const row = (rows || []).find(r => r.id === id);
  let after = before;
  if (on && row && scopeOf(row) && row.role !== 'choice') {
    const ways = rows.filter(r => scopeOf(r) === scopeOf(row) && r.role === 'choice').sort(bySort);
    if (ways.length && !ways.some(w => after.includes(w.id))) after = applyPick(rows, after, ways[0].id, true);
  }
  after = applyPick(rows, after, id, on);
  return [
    ...before.filter(x => !after.includes(x)).map(x => ({ id: x, included: false })),
    ...after.filter(x => !before.includes(x)).map(x => ({ id: x, included: true })),
  ];
}
