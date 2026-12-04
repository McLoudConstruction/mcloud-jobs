// Sums typed straight into a number box, like =12*14 or =(8+6)*7.5/2.
// Only arithmetic is read. Nothing typed is ever run as code.

export const isFormula = text => String(text ?? '').trimStart().startsWith('=');

// The answer, rounded to four places, or null if the sum can't be read.
// Negative answers are refused: no quantity or cost goes below zero.
export function evaluateFormula(text) {
  if (!isFormula(text)) return null;
  const src = String(text).trimStart().slice(1).replace(/[$,\s]/g, '').replace(/[x×X]/g, '*').replace(/÷/g, '/');
  if (!src || src.length > 200) return null;
  const tokens = src.match(/\d+\.?\d*|\.\d+|[-+*/()%]/g);
  if (!tokens || tokens.join('') !== src) return null;
  let at = 0;
  const peek = () => tokens[at];

  function sum() {
    let value = product();
    while (peek() === '+' || peek() === '-') {
      const op = tokens[at++];
      const next = product();
      value = op === '+' ? value + next : value - next;
    }
    return value;
  }
  function product() {
    let value = factor();
    while (peek() === '*' || peek() === '/') {
      const op = tokens[at++];
      const next = factor();
      value = op === '*' ? value * next : value / next;
    }
    return value;
  }
  function factor() {
    const token = tokens[at++];
    if (token === '-') return -factor();
    if (token === '+') return factor();
    let value;
    if (token === '(') {
      value = sum();
      if (tokens[at++] !== ')') return NaN;
    } else {
      value = /^[\d.]/.test(token || '') ? Number(token) : NaN;
    }
    while (peek() === '%') { at++; value /= 100; }
    return value;
  }

  const result = sum();
  if (at !== tokens.length || !Number.isFinite(result) || result < 0) return null;
  return Math.round((result + Number.EPSILON) * 10000) / 10000;
}
