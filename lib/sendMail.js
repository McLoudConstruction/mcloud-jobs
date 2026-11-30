import { companyProfile, letterheadContact } from './companyProfile';
import { contactLinks } from './brand/email';
import nodemailer from 'nodemailer';
import { getAdminClient } from './supabaseAdmin';
import { decrypt } from './integrations/crypto';
import { isBotLogin } from './botLogin';
import { tagSubjectWithJob, threadKeyFor } from './emailThreading';
import { topicFor } from './emailTopics';

// Same defaults the old hardcoded LOGO_PUBLIC_URL/BRAND_BROWN constants in
// emailTemplates.js used to carry — used only if Settings → Branding has
// never been set, so a brand-new install still sends a branded-looking
// email instead of one with blank/broken tokens.
const DEFAULT_LOGO_URL = 'https://jobs.mcloudconstruction.com/mcloud-logo.png';
const DEFAULT_BRAND_COLOR = '#7d5a2e';

// Every email template emits {{LOGO_URL}}/{{BRAND_COLOR}} placeholders
// instead of a baked-in logo/color (see emailTemplates.js) — this is the
// one place, right before an email actually goes out, that fills them in
// from whatever's live in Settings → Branding, so every email reflects
// the current uploaded logo and brand color without every call site
// having to know how to fetch settings itself.
async function getEmailBranding() {
  const admin = getAdminClient();
  const { data } = await admin.from('app_settings').select('logo_url, brand_color').eq('id', 1).maybeSingle();
  return {
    logoUrl: data?.logo_url || DEFAULT_LOGO_URL,
    brandColor: data?.brand_color || DEFAULT_BRAND_COLOR,
  };
}

// Looks up the sending staff member's signature (set by the Owner in
// Settings -> Users — see migration 119) by the `sentBy` email every
// call site already passes for the Communications Log. No match / no
// signature saved just means nothing gets appended.
async function getStaffSignature(sentByEmail) {
  if (!sentByEmail) return null;
  const admin = getAdminClient();
  const { data } = await admin.from('staff_users').select('signature_html').eq('email', sentByEmail).maybeSingle();
  return data?.signature_html || null;
}

// Turns the same signature HTML used in the email into a plain-text
// fallback for the .text part of the message, rather than requiring a
// second copy to be maintained separately.
function signatureToPlainText(signatureHtml) {
  return signatureHtml
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .trim();
}

// Every outgoing message shows the same display name, no matter what
// address is saved in Settings → Integrations (or SMTP_FROM). A bare
// address like noreply@send.mcloudconstruction.com carries no display
// name, so inboxes invent one from the local part ("Mcloudconstruction
// Noreply"). We pull just the address out of whatever was saved and
// always rebuild the header as `McLoud Construction <address>`.
const FROM_DISPLAY_NAME = 'McLoud Construction';
const DEFAULT_FROM_ADDRESS = 'info@mcloudconstruction.com';
// Replies to a no-reply style sender vanish, and mail with no reachable
// reply address scores worse with spam filters. When nobody specific sent
// a message, replies go to the shared support inbox instead.
const DEFAULT_REPLY_TO = 'info@mcloudconstruction.com';

export function formatFromHeader(configured) {
  const raw = (configured || '').trim();
  const match = raw.match(/<([^>]+)>/);
  const address = (match ? match[1] : raw).trim() || DEFAULT_FROM_ADDRESS;
  return `${FROM_DISPLAY_NAME} <${address}>`;
}

// Resend is preferred when an owner has saved an API key in Settings →
// Integrations; falls back to the existing SMTP env vars otherwise, so
// nothing breaks for anyone who hasn't set up Resend yet.
async function getResendKey() {
  const admin = getAdminClient();
  const { data } = await admin.from('integration_credentials').select('api_key_enc, config').eq('provider', 'resend').single();
  if (!data) return null;
  return { apiKey: decrypt(data.api_key_enc), fromAddress: data.config?.from_address };
}

async function sendViaResend({ apiKey, fromAddress }, { to, subject, html, text, attachmentBase64, attachmentFilename, replyTo }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: formatFromHeader(fromAddress),
      to,
      subject,
      html,
      text,
      // Resend requires the "from" address's domain to be verified for
      // sending (see technical-learnings on the send.* subdomain setup),
      // so a staff member's own inbox address can't just be dropped into
      // "from" without that verification. Reply-To doesn't have that
      // restriction and points a customer's reply straight at the staff
      // member who actually sent the message, which is the part that
      // actually matters to them.
      reply_to: replyTo || undefined,
      attachments: attachmentBase64 ? [{ filename: attachmentFilename || 'document.pdf', content: attachmentBase64 }] : undefined,
    }),
  });
  if (!res.ok) throw new Error(`Resend error: ${await res.text()}`);
}

async function sendViaSmtp({ to, subject, html, text, attachmentBase64, attachmentFilename, replyTo }) {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASSWORD) {
    throw new Error('Neither Resend nor SMTP is configured — add a Resend API key in Settings → Integrations, or set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM in Vercel.');
  }
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  const attachments = attachmentBase64
    ? [{ filename: attachmentFilename || 'document.pdf', content: attachmentBase64, encoding: 'base64' }]
    : undefined;
  await transporter.sendMail({ from: formatFromHeader(process.env.SMTP_FROM || process.env.SMTP_USER), to, subject, text, html, attachments, replyTo: replyTo || undefined });
}

// Phone, website and email for the footer of customer emails.
async function getCompanyContact() {
  let settings = null;
  try {
    ({ data: settings } = await getAdminClient().from('app_settings').select('*').eq('id', 1).maybeSingle());
  } catch { /* the built in details are used */ }
  return contactLinks(letterheadContact(companyProfile(settings)));
}

// The message exactly as it goes out: job tag on the subject, logo and brand
// color, and the sender's signature. Also used for the preview before Send.
export async function prepareMail(payload) {
  let subject = payload.subject;
  if (payload.jobId) {
    const admin = getAdminClient();
    const { data: job } = await admin.from('jobs').select('project_number').eq('id', payload.jobId).maybeSingle();
    if (job?.project_number) subject = tagSubjectWithJob(subject, job.project_number);
  }
  let html = payload.html;
  if (html && (html.includes('{{LOGO_URL}}') || html.includes('{{BRAND_COLOR}}'))) {
    const { logoUrl, brandColor } = await getEmailBranding();
    html = html.split('{{LOGO_URL}}').join(logoUrl).split('{{BRAND_COLOR}}').join(brandColor);
  }
  if (html && html.includes('{{COMPANY_CONTACT}}')) {
    html = html.split('{{COMPANY_CONTACT}}').join(await getCompanyContact());
  }
  let text = payload.text;

  // Same `sentBy` staff email used for Reply-To below also looks up
  // that person's saved signature and appends it to both the HTML and
  // plain-text bodies, so every email actually shows who sent it
  // instead of a generic footer. Every template's html is a
  // self-contained fragment (no <html>/<body> wrapper — see
  // emailTemplates.js), so appending as a sibling block after it is
  // safe rather than needing to splice into an existing document.
  const signatureHtml = await getStaffSignature(payload.sentBy);
  if (signatureHtml && html) {
    html = `${html}\n<div style="margin-top: 20px; padding-top: 16px; border-top: 1px solid #e5e0d3; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 13px; color: #4a4436;">${signatureHtml}</div>`;
  }
  if (signatureHtml && text) {
    text = `${text}\n\n--\n${signatureToPlainText(signatureHtml)}`;
  }

  // Whoever actually triggered this send (staff member logged in at the
  // time) gets set as Reply-To, so a customer's reply lands in that
  // person's real inbox instead of bouncing off the generic sending
  // address. Every call site already threads a `sentBy` staff email
  // through for the Communications Log — this reuses it rather than
  // requiring a second field. An explicit `replyTo` on the payload wins
  // if a caller ever needs to override it.
  const replyTo = payload.replyTo || payload.sentBy || DEFAULT_REPLY_TO;
  const taggedPayload = { ...payload, subject, html, text, replyTo };
  return taggedPayload;
}

// Single entry point for actually dispatching an email — picks Resend or
// SMTP the same way every time, and reports back which one it used so
// callers can log it. Throws on failure; callers decide how to log/report.
//
// Every send that carries a jobId gets the job number tagged onto its
// subject line ([Project #MC26003C]) — this is what lets a reply get filed
// back onto the right job's thread later, and it's applied here, once,
// so no caller has to remember to do it themselves.
export async function sendMail(payload) {
  // Bot logins have no mailbox, so they are dropped from every send.
  const recipients = [payload.to].flat().filter(to => !isBotLogin(to));
  if (!recipients.length) return { provider: 'skipped', subject: payload.subject };
  if (Array.isArray(payload.to)) payload = { ...payload, to: recipients };
  const taggedPayload = await prepareMail(payload);
  const { subject, html, text } = taggedPayload;
  const resend = await getResendKey();
  const provider = resend ? 'resend' : 'smtp';
  if (resend) {
    await sendViaResend(resend, taggedPayload);
  } else {
    await sendViaSmtp(taggedPayload);
  }

  // File the send into the Inbox (the job's, or the overall system Inbox when
  // it isn't tied to a job) right here,
  // once, for every caller — the /api/send-email route, portal invites,
  // the daily-automations cron — instead of each one remembering to do it.
  // Best-effort: a logging failure must never turn a delivered email into
  // an error for the caller.
  // `noInbox` is for staff-only alerts (the owner's copy of a notification) —
  // they carry a job number but aren't a conversation with anyone on the job.
  if (!payload.noInbox) {
    try {
      const admin = getAdminClient();
      const fromEmail = (resend ? resend.fromAddress : (process.env.SMTP_FROM || process.env.SMTP_USER) || '').replace(/^.*<|>.*$/g, '').trim() || null;
      await admin.from('email_messages').insert({
        job_id: payload.jobId || null,
        direction: 'outbound',
        provider: 'resend' === provider ? 'resend' : 'smtp',
        from_email: fromEmail,
        to_email: Array.isArray(payload.to) ? payload.to.join(', ') : payload.to,
        subject,
        // Sign-in / activation emails carry a live one-time link — the
        // conversation records that it was sent, never the link itself.
        snippet: payload.sensitive ? 'Sign-in link sent (contents not stored).' : (text || '').slice(0, 200),
        body_text: payload.sensitive ? null : (text || null),
        body_html: payload.sensitive ? null : (html || null),
        thread_key: threadKeyFor(payload.jobId, subject),
        topic: payload.topic || topicFor(payload.category),
        received_at: new Date().toISOString(),
        read: true,
      });
    } catch (logErr) {
      console.error('email_messages insert failed:', logErr.message);
    }
  }
  return { provider, subject };
}
