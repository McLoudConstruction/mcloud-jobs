'use client';
// A number box that also takes a sum: type =12*14 and press Enter or leave the
// box. Plain numbers pass straight through as they are typed.
import { useState } from 'react';
import { evaluateFormula, isFormula } from '../lib/cellMath';

export default function MathInput({ value, onChange, onBlur, onKeyDown, ...props }) {
  const [draft, setDraft] = useState(null);
  const [bad, setBad] = useState(false);
  const answer = draft === null ? null : evaluateFormula(draft);

  function type(text) {
    setBad(false);
    if (isFormula(text)) { setDraft(text); return; }
    setDraft(null);
    onChange(text);
  }
  function finish() {
    if (draft === null) return true;
    // A sum that can't be read stays on screen and the saved number is left alone.
    if (answer === null) { setBad(true); return false; }
    setDraft(null);
    onChange(String(answer));
    return true;
  }

  return (
    <>
      <input inputMode="decimal" {...props} value={draft ?? value ?? ''} aria-invalid={bad || undefined}
        onChange={e => type(e.target.value)}
        onBlur={e => { finish(); onBlur?.(e); }}
        onKeyDown={e => {
          if (draft !== null && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(null); setBad(false); return; }
          if (e.key === 'Enter' && !finish()) { e.preventDefault(); e.stopPropagation(); return; }
          onKeyDown?.(e);
        }} />
      {draft !== null && (
        <em className={`mc-math${bad ? ' bad' : ''}`} role="status">
          {answer !== null ? `= ${answer.toLocaleString('en-US', { maximumFractionDigits: 4 })}` : bad ? 'Can’t read that sum' : '='}
        </em>
      )}
    </>
  );
}
