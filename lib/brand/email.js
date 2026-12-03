// The email version of the client brand: a plain letter with one clear button
// and the wordmark at the foot. Table based so mail apps lay it out the same.
// {{COMPANY_CONTACT}} is filled by sendMail from Settings.
import { BRAND } from './tokens.js';

export const SITE_URL = 'https://jobs.mcloudconstruction.com';
const BODY = "'Work Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif";

export function escapeHtml(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Footer phone, website and email as links in the footer color, so mail apps
// do not add their own blue underlined ones.
export function contactLinks(items) {
  return items.map(item => {
    const href = item.includes('@') ? `mailto:${item}`
      : /^[\d\s()+.-]+$/.test(item) ? `tel:${item.replace(/[^\d+]/g, '')}`
      : `https://${item}`;
    return `<a href="${escapeHtml(href)}" style="color:${BRAND.muted};text-decoration:none;">${escapeHtml(item)}</a>`;
  }).join(' &middot; ');
}

export const SIGNOFF_START = '<!--signoff-->';
export const SIGNOFF_END = '<!--/signoff-->';
const DEFAULT_SIGNOFF = 'McLoud Construction';

// "Hi Pat, your estimate is ready." reads as a letter when the greeting has its
// own line. A comma that belongs to a company name (Acme, Inc.) stays with it.
export function splitGreeting(paragraph) {
  const match = /^(Hi [^\n]*?(?:, (?:Inc|LLC|Ltd)\.?)?),(?! (?:Inc|LLC|Ltd)\b)\s+([\s\S]+)$/.exec(paragraph || '');
  return match ? [`${match[1]},`, match[2].charAt(0).toUpperCase() + match[2].slice(1)] : [paragraph];
}

// The signoff block, marked so sendMail can put the sender's own signature in
// its place.
export function signoffHtml(text) {
  return `<p style="font-family:${BODY};font-size:15px;line-height:1.65;color:${BRAND.ink};margin:0 0 16px;">${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
}

// Written like a letter: the message, one button, who it is from, and the logo
// at the foot. Every value passed in is plain text and is escaped here. The
// title is not printed, since the subject line already says it.
export function brandEmail({ paragraphs = [], code = '', rows = [], cta = null, closing = '', footnote = '', signoff = DEFAULT_SIGNOFF }) {
  const p = (text, style = '') => `<p style="font-family:${BODY};font-size:15px;line-height:1.65;color:${BRAND.ink};margin:0 0 16px;${style}">${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
  const [first, ...rest] = paragraphs.filter(Boolean);
  const body = first ? [...splitGreeting(first), ...rest] : [];
  const sign = signoff === DEFAULT_SIGNOFF ? `Thank you,\n${DEFAULT_SIGNOFF}` : signoff;
  const codeBlock = code ? `<p style="font-family:${BODY};font-size:30px;font-weight:700;letter-spacing:6px;color:${BRAND.ink};margin:0 0 20px;">${escapeHtml(code)}</p>` : '';
  const table = rows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border-top:1px solid ${BRAND.rule};">${rows.map(([label, value]) => `<tr><td style="font-family:${BODY};font-size:14px;color:${BRAND.muted};padding:10px 0;border-bottom:1px solid ${BRAND.rule};">${escapeHtml(label)}</td><td align="right" style="font-family:${BODY};font-size:14px;font-weight:600;color:${BRAND.ink};padding:10px 0 10px 12px;border-bottom:1px solid ${BRAND.rule};">${escapeHtml(value)}</td></tr>`).join('')}</table>` : '';
  const button = cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;"><tr><td style="background:${BRAND.ink};border-radius:6px;"><a href="${escapeHtml(cta.url)}" style="display:inline-block;padding:13px 26px;font-family:${BODY};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(cta.label)}</a></td></tr></table>` : '';

  const html = `<div style="background:${BRAND.sheet};padding:8px 4px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
<tr><td style="padding:12px 12px 0;">
${body.map(t => p(t)).join('')}${codeBlock}${table}${button}${closing ? p(closing) : ''}${footnote ? p(footnote, `font-size:12px;color:${BRAND.muted};`) : ''}${sign ? `${SIGNOFF_START}${signoffHtml(sign)}${SIGNOFF_END}` : ''}
</td></tr>
<tr><td style="padding:20px 12px 16px;border-top:1px solid ${BRAND.rule};">
<img src="${SITE_URL}/brand/mcloud-wordmark.png" width="112" height="40" alt="McLoud Construction" style="display:block;border:0;width:112px;height:auto;margin-bottom:12px;">
<div style="font-family:${BODY};font-size:11px;line-height:1.8;color:${BRAND.muted};">{{COMPANY_CONTACT}}<br>McLoud Contracting, LLC, doing business as McLoud Construction</div>
</td></tr>
</table></div>`;

  const text = [
    ...body,
    code,
    rows.map(([l, v]) => `${l}: ${v}`).join('\n'),
    cta ? `${cta.label}: ${cta.url}` : '',
    closing,
    footnote,
    sign,
  ].filter(Boolean).join('\n\n');

  return { html, text };
}
