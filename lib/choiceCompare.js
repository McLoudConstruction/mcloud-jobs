// How the Choices differ, worked out from their scope lines. Lines match when
// their wording matches. Nothing is stored. Pure functions.

const key = line => String(line?.text || '').trim().replace(/\s+/g, ' ').toLowerCase();

function linesOf(choice) {
  const seen = new Map();
  for (const line of choice.scope || []) if (key(line) && !seen.has(key(line))) seen.set(key(line), String(line.text).trim());
  return seen;
}

// choices: [{ id, label, scope, price }] in order. The first is the base.
export function compareChoices(choices) {
  if (!choices || choices.length < 2) return null;
  const all = choices.map(linesOf);
  const [base] = all;
  const shared = [...base.keys()].filter(k => all.every(m => m.has(k))).map(k => base.get(k));
  const basePrice = Number(choices[0].price) || 0;
  const others = choices.slice(1).map((c, i) => {
    const mine = all[i + 1];
    const added = [...mine.keys()].filter(k => !base.has(k)).map(k => mine.get(k));
    const removed = [...base.keys()].filter(k => !mine.has(k)).map(k => base.get(k));
    const price = Number(c.price) || 0;
    return { id: c.id, label: c.label, added, removed, changes: added.length + removed.length, difference: price && basePrice ? price - basePrice : null, empty: mine.size === 0 };
  });
  return { base: { id: choices[0].id, label: choices[0].label }, shared, others };
}
