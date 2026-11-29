// Project Number format: MC-{YYYY}-{NNNN}, e.g. MC-2026-0100. One counter per
// calendar year for commercial and residential together. Assigned exactly once,
// at creation (assignNextProjectNumber), and never changed.
//
// Numbers issued before this format (MC26014C, MC26014R) stay as they are and
// still count toward the year's sequence, so nothing is ever handed out twice.
const CURRENT = /^MC-(\d{4})-(\d+)$/;
const EARLIER = /^MC(\d{2})(\d+)[CR]$/;
const FIRST = 100;

export function projectSequence(number, year) {
  const text = String(number || '').trim();
  let match = text.match(CURRENT);
  if (match) return Number(match[1]) === year ? Number(match[2]) : null;
  match = text.match(EARLIER);
  if (match) return match[1] === String(year).slice(-2) ? Number(match[2]) : null;
  return null;
}

// Works from the full list of issued numbers, not the newest row: creation
// order and assignment order can differ when two jobs are entered together.
export function nextProjectNumber(existingNumbers, projectType, now) {
  const year = (now || new Date()).getFullYear();
  let max = FIRST - 1;
  for (const number of existingNumbers || []) {
    const value = projectSequence(number, year);
    if (value !== null && value > max) max = value;
  }
  return `MC-${year}-${String(max + 1).padStart(4, '0')}`;
}
