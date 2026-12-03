// The emailed code that proves the person signing from a no login link controls
// the signer's email. Server only. Only hashes are stored.
import { createHash, randomBytes, randomInt } from 'crypto';
import { brandEmail } from './brand/email.js';

export const newCode = () => String(randomInt(0, 1000000)).padStart(6, '0');
export const newPass = () => randomBytes(32).toString('base64url');
export const hashFor = (token, value) => createHash('sha256').update(`${token}|${value}`).digest('hex');

export function codeEmail(code) {
  const { html, text } = brandEmail({
    paragraphs: ['Your code is'],
    code,
    closing: 'Enter it on the signing page to review and sign your contract. It works for 15 minutes.',
    footnote: 'If you did not ask for this, you can ignore this email.',
  });
  return { subject: 'Your signing code', html, text };
}
