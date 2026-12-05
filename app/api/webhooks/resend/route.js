import { getAdminClient } from '../../../../lib/supabaseAdmin';
import { verifySignature, readEvent } from '../../../../lib/resendEvents';

export const dynamic = 'force-dynamic';

// Resend calls this when an email is delivered, bounces or is reported as spam.
// The signing secret from the Resend dashboard goes in RESEND_WEBHOOK_SECRET.
export async function POST(request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return Response.json({ error: 'RESEND_WEBHOOK_SECRET is not set.' }, { status: 500 });
  const body = await request.text();
  const valid = verifySignature({
    secret, body,
    id: request.headers.get('svix-id'),
    timestamp: request.headers.get('svix-timestamp'),
    signature: request.headers.get('svix-signature'),
  });
  if (!valid) return Response.json({ error: 'Bad signature.' }, { status: 401 });

  let event = null;
  try { event = readEvent(JSON.parse(body)); } catch { return Response.json({ error: 'Not JSON.' }, { status: 400 }); }
  if (!event) return Response.json({ skipped: true });

  const { data, error } = await getAdminClient().rpc('record_email_event', {
    message_id_in: event.messageId,
    status_in: event.status,
    detail_in: event.detail,
    recipients_in: event.recipients,
    block_in: event.block,
    at_in: event.at,
  });
  if (error) {
    console.error('record_email_event failed:', error.message);
    return Response.json({ error: 'Could not record the event.' }, { status: 500 });
  }
  // A very fast event can beat the row being saved. Asking Resend to try again
  // covers that. Older unknown messages were not sent by this app.
  const fresh = event.at && Date.now() - new Date(event.at).getTime() < 10 * 60 * 1000;
  if (data === 'unknown' && fresh) return Response.json({ retry: true }, { status: 503 });
  return Response.json({ result: data });
}
