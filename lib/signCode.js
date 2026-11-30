// The emailed code that proves the person signing from a no login link controls
// the signer's email. Server only. Only hashes are stored.
import { createHash, randomBytes, randomInt } from 'crypto';

export const newCode = () => String(randomInt(0, 1000000)).padStart(6, '0');
export const newPass = () => randomBytes(32).toString('base64url');
export const hashFor = (token, value) => createHash('sha256').update(`${token}|${value}`).digest('hex');

export function codeEmail(code) {
  const subject = 'Your signing code';
  const text = `Your code is ${code}\n\nEnter it on the signing page to review and sign your contract. It works for 15 minutes.\n\nIf you did not ask for this, you can ignore this email.\n\nMcLoud Construction`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1C1B19;line-height:1.5">
<img src="{{LOGO_URL}}" alt="McLoud Construction" style="width:160px;height:auto;margin-bottom:16px">
<p>Your code is</p>
<p style="font-size:30px;font-weight:700;letter-spacing:6px;margin:4px 0 16px">${code}</p>
<p>Enter it on the signing page to review and sign your contract. It works for 15 minutes.</p>
<p style="color:#6b6350">If you did not ask for this, you can ignore this email.</p>
</div>`;
  return { subject, text, html };
}
