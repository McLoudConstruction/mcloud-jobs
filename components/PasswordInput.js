'use client';
// A password box with a button to show or hide what was typed.
import { useState } from 'react';

const EYE = <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></>;
const EYE_OFF = <><path d="M10.7 5.1A10.4 10.4 0 0 1 12 5c6.500 0 10 7 10 7a17.600 17.600 0 0 1-2.200 3.200M6.600 6.600C3.700 8.500 2 12 2 12s3.500 7 10 7a10 10 0 0 0 5.400-1.600" /><path d="M9.900 9.900a3 3 0 0 0 4.200 4.200M3 3l18 18" /></>;

export default function PasswordInput({ showLabel = 'Show password', hideLabel = 'Hide password', ...props }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="pw-field">
      <input {...props} type={shown ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button type="button" className="pw-eye" onClick={() => setShown(v => !v)} aria-label={shown ? hideLabel : showLabel} aria-pressed={shown}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shown ? EYE_OFF : EYE}</svg>
      </button>
    </div>
  );
}
