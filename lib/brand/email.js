// The email version of the client document design: wordmark, gold rule, one
// clear button, company line. Table based so mail apps lay it out the same.
// {{COMPANY_CONTACT}} is filled by sendMail from Settings.
import { BRAND } from './tokens.js';

export const SITE_URL = 'https://jobs.mcloudconstruction.com';
const BODY = "'Work Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif";
const DISPLAY = "'Big Shoulders Display', 'Arial Narrow', 'Helvetica Neue', Arial, sans-serif";
const MONO = "'IBM Plex Mono', Menlo, Consolas, monospace";

export function escapeHtml(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Every value passed in is plain text and is escaped here.
export function brandEmail({ title, paragraphs = [], rows = [], cta = null, footnote = '', signoff = 'McLoud Construction' }) {
  const p = (text, style = '') => `<p style="font-family:${BODY};font-size:16px;line-height:1.6;color:${BRAND.ink};margin:0 0 16px;${style}">${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
  const table = rows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px;border-top:2px solid ${BRAND.ink};">${rows.map(([label, value]) => `<tr><td style="font-family:${BODY};font-size:15px;color:${BRAND.ink};padding:10px 0;border-bottom:1px solid ${BRAND.rule};">${escapeHtml(label)}</td><td align="right" style="font-family:${MONO};font-size:15px;color:${BRAND.ink};padding:10px 0 10px 12px;border-bottom:1px solid ${BRAND.rule};">${escapeHtml(value)}</td></tr>`).join('')}</table>` : '';
  const button = cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 22px;"><tr><td style="background:${BRAND.ink};border-radius:6px;"><a href="${escapeHtml(cta.url)}" style="display:inline-block;padding:14px 28px;font-family:${BODY};font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(cta.label)}</a></td></tr></table>` : '';

  const html = `<div style="background:${BRAND.paper};padding:24px 12px;">
<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:${BRAND.sheet};">
<tr><td style="padding:24px 28px 16px;border-bottom:2px solid ${BRAND.tan};"><img src="${SITE_URL}/brand/mcloud-wordmark.png" width="140" height="50" alt="McLoud Construction" style="display:block;border:0;width:140px;height:auto;"></td></tr>
<tr><td style="padding:26px 28px 14px;">
<h1 style="font-family:${DISPLAY};font-size:28px;line-height:1.15;text-transform:uppercase;color:${BRAND.ink};margin:0 0 16px;">${escapeHtml(title)}</h1>
${paragraphs.filter(Boolean).map(t => p(t)).join('')}${table}${button}${footnote ? p(footnote, `font-size:13px;color:${BRAND.muted};`) : ''}${signoff ? p(signoff, 'margin-bottom:6px;') : ''}
</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:2px solid ${BRAND.tan};font-family:${MONO};font-size:11px;line-height:1.8;color:${BRAND.muted};">McLOUD CONTRACTING, LLC &middot; DOING BUSINESS AS MCLOUD CONSTRUCTION<br>{{COMPANY_CONTACT}}</td></tr>
</table></div>`;

  const text = [
    title,
    ...paragraphs.filter(Boolean),
    rows.map(([l, v]) => `${l}: ${v}`).join('\n'),
    cta ? `${cta.label}: ${cta.url}` : '',
    footnote,
    signoff,
  ].filter(Boolean).join('\n\n');

  return { html, text };
}
