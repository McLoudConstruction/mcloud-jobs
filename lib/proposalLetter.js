// Small pure helpers for the customer proposal letter (components/estimate).
// Kept apart from the React file so they can be tested.

// Staff sometimes title a test job "TEST: Something". A customer never sees that.
export function cleanTitle(title) {
  const text = String(title || '');
  const stripped = text.replace(/^\s*TEST\b[^:]*:\s*/i, '').trim();
  return stripped || text.trim();
}

// The sticky bar shows for an open estimate that has something to pick, until
// it is approved.
export function hasDock(doc, readOnly = false) {
  return !readOnly && !!doc.open && !!doc.priced && (doc.choices.length > 0 || doc.options.length > 0);
}

// The one primary button. 'continue' goes to the contract (one signature),
// 'approve' opens the approval step on the page, 'signin' starts the sign in
// handoff from the no login link.
export function ctaLabel(mode, choice) {
  const tag = choice?.tag;
  if (mode === 'continue') return tag ? `Continue with ${tag}` : 'Continue to contract';
  if (mode === 'signin') return tag ? `Sign in to approve ${tag}` : 'Sign in to approve';
  return tag ? `Approve ${tag}` : 'Approve estimate';
}

// Where the single "Ask a question" is filed. Threads can only hang on a line,
// a Choice or an Option, so a question goes to the Choice being looked at, or
// else the first line or Option. Returns null when nothing can hold it.
export function askTarget(doc, choiceId) {
  const choice = doc.choices.find(c => c.id === choiceId) || doc.choices[0];
  if (choice) return { kind: 'choice', id: choice.id, label: `${choice.tag}${choice.name ? `: ${choice.name}` : ''}` };
  const line = doc.baseLines.find(l => l.id);
  if (line) return { kind: 'line', id: line.id, label: line.text };
  const option = doc.options[0];
  return option ? { kind: 'option', id: option.id, label: option.label } : null;
}

export const includedNames = lines => (lines || []).map(l => l.text).filter(Boolean);

export const paragraphs = text => String(text || '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
