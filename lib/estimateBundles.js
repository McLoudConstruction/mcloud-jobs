// Bundle savings on estimates with several scopes. Pure functions. The database
// figures the same amounts at submit (_bundle_savings, migration 223).
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const toCents = v => Math.round(num(v) * 100);
const scopeOf = r => r.scope_id ?? r.scopeId ?? null;
const uniq = list => [...new Set(list || [])];
const inOrder = (a, b) => num(a.sort_order) - num(b.sort_order)
  || String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id));

// The picked way of doing each of a bundle's scopes, or null if it does not apply.
function qualifying(bundle, rows, wanted) {
  const scopes = uniq(bundle.scope_ids);
  if (scopes.length < 2) return null;
  const limits = bundle.choice_ids || [];
  const found = [];
  for (const scope of scopes) {
    const ways = rows.filter(r => scopeOf(r) === scope);
    const pick = ways.find(r => r.role === 'choice' && wanted.has(r.id));
    if (!pick) return null;
    if (ways.some(r => limits.includes(r.id)) && !limits.includes(pick.id)) return null;
    found.push(pick);
  }
  return found;
}

// [{ id, label, amount }] for what is picked now.
export function appliedBundles(bundles, rows, optionIds) {
  const wanted = new Set(optionIds || []);
  const list = rows || [];
  let remaining = list.filter(r => r.role === 'choice' && wanted.has(r.id)).reduce((s, r) => s + toCents(r.price), 0);
  const out = [];
  for (const bundle of [...(bundles || [])].sort(inOrder)) {
    const found = qualifying(bundle, list, wanted);
    if (!found) continue;
    const base = found.reduce((s, r) => s + toCents(r.price), 0);
    // Whole numbers throughout, so half a cent rounds the way the database does.
    const value = toCents(bundle.value);
    const full = bundle.kind === 'percent' ? Math.floor((base * value + 5000) / 10000) : value;
    const amount = Math.min(full, base, remaining);
    if (amount <= 0) continue;
    remaining -= amount;
    out.push({ id: bundle.id, label: String(bundle.label || '').trim() || 'Bundle savings', amount: amount / 100 });
  }
  return out;
}

export const bundleWorth = bundle => (bundle.kind === 'percent'
  ? `${num(bundle.value)}%`
  : `$${num(bundle.value).toLocaleString('en-US', { minimumFractionDigits: num(bundle.value) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`);

const joinAnd = list => (list.length > 2 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list.join(' and '));

// "Save $750 when you do both Shower and Hall floor". scopes: [{ id, name }].
export function offerText(bundle, scopes, rows) {
  const names = uniq(bundle.scope_ids).map(id => {
    const scope = (scopes || []).find(s => s.id === id);
    if (!scope) return null;
    const only = (rows || []).filter(r => scopeOf(r) === id && (bundle.choice_ids || []).includes(r.id));
    return only.length ? `${scope.name} (${only.map(r => r.name || r.label).join(' or ')})` : scope.name;
  }).filter(Boolean);
  return `Save ${bundleWorth(bundle)} when you do ${names.length > 2 ? 'all of' : 'both'} ${joinAnd(names)}`;
}

// What still needs finishing before the estimate can be sent.
export const unfinishedBundles = bundles => (bundles || []).filter(b => uniq(b.scope_ids).length < 2 || num(b.value) <= 0);

// Pairs of bundles a customer can get at the same time on a shared scope.
export function bundleOverlaps(bundles, rows) {
  const out = [];
  const list = [...(bundles || [])].sort(inOrder).filter(b => uniq(b.scope_ids).length > 1);
  list.forEach((a, i) => list.slice(i + 1).forEach(b => {
    const shared = uniq(a.scope_ids).filter(s => b.scope_ids.includes(s));
    if (!shared.length) return;
    const clash = shared.some(scope => {
      const ways = (rows || []).filter(r => scopeOf(r) === scope && r.role === 'choice').map(r => r.id);
      const allowed = bundle => { const only = ways.filter(id => (bundle.choice_ids || []).includes(id)); return only.length ? only : ways; };
      return !allowed(a).some(id => allowed(b).includes(id));
    });
    if (!clash) out.push({ a, b, scopeId: shared[0] });
  }));
  return out;
}
