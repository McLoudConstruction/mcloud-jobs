import { sendMail, prepareMail } from '../../../lib/sendMail';
import { logCommunication } from '../../../lib/logCommunication';
import { blockNonStaff } from '../../../lib/staffGuard';

export async function POST(request) {
  const blocked = await blockNonStaff(request);
  if (blocked) return blocked;
  let body = {};
  try {
    body = await request.json();
    // Builds the message without sending or logging anything.
    if (body.preview === true) {
      const mail = await prepareMail({ to: body.to, subject: body.subject, html: body.html, text: body.text, jobId: body.jobId, sentBy: body.sentBy });
      return Response.json({ preview: { subject: mail.subject, html: mail.html || '' } });
    }
    const { to, subject, category, jobId, sentBy, html, text } = body;
    const logMeta = { category: category || 'general', toEmail: to, subject: subject || null, jobId: jobId || null, sentBy: sentBy || null };

    if (!to || !to.trim()) {
      await logCommunication({ ...logMeta, toEmail: to || '(none)', status: 'failed', errorMessage: 'No recipient email is on file.' });
      return Response.json({ error: 'No recipient email is on file for this job yet.' }, { status: 400 });
    }

    const { provider, subject: taggedSubject, messageId } = await sendMail(body);

    await logCommunication({ ...logMeta, subject: taggedSubject || logMeta.subject, status: 'sent', provider, messageId });

    // sendMail() files job-tagged sends onto the job's email thread itself.

    return Response.json({ success: true });
  } catch (err) {
    const { to, subject, category, jobId, sentBy } = body || {};
    await logCommunication({ category: category || 'general', toEmail: to || '(none)', subject: subject || null, jobId: jobId || null, sentBy: sentBy || null, status: 'failed', errorMessage: err.message });
    return Response.json({ error: err.message || 'Failed to send email.' }, { status: 500 });
  }
}
