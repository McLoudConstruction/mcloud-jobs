// Checking and reading Resend webhooks. Server only.
import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCE_SECONDS = 300;

// Resend signs with the Svix scheme: HMAC SHA256 of "id.timestamp.body".
export function verifySignature({ secret, id, timestamp, signature, body, now = Date.now() }) {
  if (!secret || !id || !timestamp || !signature) return false;
  if (!(Math.abs(now / 1000 - Number(timestamp)) <= TOLERANCE_SECONDS)) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest();
  return signature.split(' ').some(part => {
    const [version, value] = part.split(',');
    if (version !== 'v1' || !value) return false;
    const given = Buffer.from(value, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

const STATUS = {
  'email.delivered': 'delivered',
  'email.delivery_delayed': 'delayed',
  'email.bounced': 'bounced',
  'email.failed': 'failed',
  'email.suppressed': 'suppressed',
  'email.complained': 'complained',
};

// Null for anything we do not record, opens and clicks included.
export function readEvent(event) {
  const status = STATUS[event?.type];
  const data = event?.data || {};
  if (!status || !data.email_id) return null;
  const temporary = /temporary|transient/i.test(data.bounce?.type || '');
  return {
    messageId: data.email_id,
    status,
    detail: data.bounce?.message || data.failed?.reason || data.suppressed?.message || null,
    recipients: [data.to || []].flat(),
    // Only a permanent bounce or a spam report takes an address off outreach.
    block: status === 'complained' || (status === 'bounced' && !temporary),
    at: event.created_at || null,
  };
}
