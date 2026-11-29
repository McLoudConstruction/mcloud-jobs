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

// Every value passed in is plain text and is escaped here.
export function brandEmail({ title, paragraphs = [], rows = [], cta = null, footnote = '', signoff = 'McLoud Construction' }) {
  const p = (text, style = '') => `<p style="font-family:${BODY};font-size:14px;line-height:1.6;color:${BRAND.ink};margin:0 0 12px;${style}">${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
  const table = rows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;border-top:2px solid ${BRAND.ink};">${rows.map(([label, value]) => `<tr><td style="font-family:${BODY};font-size:13px;color:${BRAND.ink};padding:8px 0;border-bottom:1px solid ${BRAND.rule};">${escapeHtml(label)}</td><td align="right" style="font-family:${MONO};font-size:13px;color:${BRAND.ink};padding:8px 0 8px 12px;border-bottom:1px solid ${BRAND.rule};">${escapeHtml(value)}</td></tr>`).join('')}</table>` : '';
  const button = cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;"><tr><td style="background:${BRAND.ink};border-radius:6px;"><a href="${escapeHtml(cta.url)}" style="display:inline-block;padding:11px 22px;font-family:${BODY};font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(cta.label)}</a></td></tr></table>` : '';

  const html = `<div style="background:${BRAND.paper};padding:20px 12px;">
<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:${BRAND.sheet};">
<tr><td style="padding:18px 24px 12px;border-bottom:2px solid ${BRAND.tan};"><img src="${SITE_URL}/brand/mcloud-wordmark.png" width="112" height="40" alt="McLoud Construction" style="display:block;border:0;width:112px;height:auto;"></td></tr>
<tr><td style="padding:20px 24px 8px;">
<h1 style="font-family:${DISPLAY};font-size:21px;line-height:1.2;text-transform:uppercase;color:${BRAND.ink};margin:0 0 12px;">${escapeHtml(title)}</h1>
${paragraphs.filter(Boolean).map(t => p(t)).join('')}${table}${button}${footnote ? p(footnote, `font-size:12px;color:${BRAND.muted};`) : ''}${signoff ? p(signoff, 'margin-bottom:6px;') : ''}
</td></tr>
<tr><td style="padding:12px 24px 16px;border-top:2px solid ${BRAND.tan};font-family:${MONO};font-size:10px;line-height:1.8;color:${BRAND.muted};">McLOUD CONTRACTING, LLC &middot; DOING BUSINESS AS MCLOUD CONSTRUCTION<br>{{COMPANY_CONTACT}}</td></tr>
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
