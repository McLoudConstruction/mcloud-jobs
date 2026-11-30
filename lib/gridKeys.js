// Moving around the cost grid with the keyboard.

export function isTyping(el) {
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

// The row to move to, or null to leave the key alone.
export function nextRow(key, shift, index, count) {
  const step = key === 'ArrowDown' || (key === 'Enter' && !shift) ? 1 : key === 'ArrowUp' || (key === 'Enter' && shift) ? -1 : 0;
  const next = index + step;
  return step && next >= 0 && next < count ? next : null;
}

export function gridMove(event, root) {
  const col = event.target?.dataset?.col;
  if (!col || !root || event.ctrlKey || event.metaKey || event.altKey) return;
  const cells = [...root.querySelectorAll(`input[data-col="${col}"]`)];
  const index = cells.indexOf(event.target);
  const next = nextRow(event.key, event.shiftKey, index, cells.length);
  // Enter on the last line goes on to the add box.
  const target = next !== null ? cells[next] : event.key === 'Enter' && !event.shiftKey ? root.querySelector('[data-add-line]') : null;
  if (!target) return;
  event.preventDefault();
  target.focus();
  target.select?.();
}
