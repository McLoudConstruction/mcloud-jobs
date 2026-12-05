'use client';
// One of the saved backup codes.
export default function BackupCodeInput({ id, value, onChange, ...props }) {
  return (
    <input
      {...props}
      id={id}
      type="text"
      autoComplete="off"
      autoCapitalize="characters"
      spellCheck={false}
      placeholder="XXXXX-XXXXX"
      maxLength={14}
      value={value}
      onChange={e => onChange(e.target.value.toUpperCase())}
    />
  );
}
