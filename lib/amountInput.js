// A typed money or percent box. The text stays as typed and is read on Save, so
// a dollar sign, a comma or a half typed decimal never turns into "NaN".
export function readAmount(value, label) {
  const text = String(value ?? '').replace(/[$,%\s]/g, '');
  if (!text) return null;
  const number = Number(text);
  if (!/^\d*\.?\d*$/.test(text) || !Number.isFinite(number)) throw new Error(`${label} needs to be a number, such as 1,000,000.`);
  return number;
}
