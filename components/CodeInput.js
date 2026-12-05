'use client';
// The six digit code from an authenticator app.
import { cleanCode } from '../lib/twoStep';

export default function CodeInput({ id, value, onChange, ...props }) {
  return (
    <input
      {...props}
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      placeholder="6 digit code"
      value={value}
      onChange={e => onChange(cleanCode(e.target.value))}
    />
  );
}
