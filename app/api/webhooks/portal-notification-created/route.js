import { getAdminClient } from '../../../../lib/supabaseAdmin';
import { sendMail } from '../../../../lib/sendMail';
import { pushSubNotification } from '../../../../lib/pushSend';
import { logCommunication } from '../../../../lib/logCommunication';
import { buildMessageReceivedEmail, buildRfpAwardedEmail, buildRfpReminderEmail, buildPaymentFailedEmail, buildPortalAlertEmail } from '../../../../lib/emailTemplates';
import { jobGreeting } from '../../../../lib/names';

const PORTAL_URL = 'https://jobs.mcloudconstruction.com/customerportal';
const SUB_PORTAL_URL = 'https://jobs.mcloudconstruction.com/sub-portal';

// Short "needs your attention" categories that share one email layout. The
// notification's own message sentence is the email body, so the bell and the
// email always say the same thing. Anything not listed here keeps its
// previous behaviour (the generic "you have a new message" email).
const ALERT_CATEGORIES = {
  subcontractor: {
    compliance_missing: { headline: 'Documents still needed', ctaLabel: 'Finish my documents', path: '/settings' },
    compliance_expiring: { headline: 'Document expiring soon', ctaLabel: 'Upload renewed document', path: '/settings' },
    compliance_expired: { headline: 'Document expired', ctaLabel: 'Upload current document', path: '/settings' },
    compliance_reviewed: { headline: 'Compliance document reviewed', ctaLabel: 'View my documents', path: '/settings' },
    lien_waiver_requested: { headline: 'Lien waiver requested', ctaLabel: 'Review & sign', path: '/waivers' },
    punch_assigned: { headline: 'Punch list item assigned', ctaLabel: 'View punch list', path: '/punch' },
    schedule_change: { headline: 'Schedule update', ctaLabel: 'View schedule', path: '/calendar' },
    punch_final: { headline: 'Final punch list published', ctaLabel: 'View punch list', path: '/punch' },
    punch_schedule_request: { headline: 'Please schedule your punch list items', ctaLabel: 'View punch list', path: '/punch' },
  },
  customer: {
    punch_update: { headline: 'Punch list update', ctaLabel: 'View my project', path: '' },
    warranty_update: { headline: 'Warranty request update', ctaLabel: 'View my project', path: '' },
    schedule_change: { headline: 'Your project schedule was updated', ctaLabel: 'View schedule', path: '' },
    punch_review: { headline: 'Your punch list is ready for review', ctaLabel: 'Review my punch list', path: '/warranty' },
    punch_final: { headline: 'Your final punch list is published', ctaLabel: 'View my punch list', path: '/warranty' },
  },
};

// Mirror of /api/webhooks/notification-created (migration 111), but for
// portal_notifications (migration 126) — the customer/sub-facing table.
// Every row there gets emailed unconditionally (no owner_notify-style
// opt-out): unlike an internal staff alert, "you have a message" or
// "you were awarded this RFP" IS the email, not a copy of one.
export async function POST(request) {
  if (!process.env.NOTIFICATION_WEBHOOK_SECRET) {
    return Response.json({ error: 'NOTIFICATION_WEBHOOK_SECRET is not set.' }, { status: 500 });
  }
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.NOTIFICATION_WEBHOOK_SECRET}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const { recipient_kind: recipientKind, job_id: jobId, company_id: companyId, category, message, source_id: sourceId, meta } = body;
  if (!recipientKind) return Response.json({ error: 'Missing recipient_kind.' }, { status: 400 });

  // The review invitation is emailed by the daily automation with its own
  // template (so it can be reminded and retried). The portal row exists only
  // so the customer's bell shows it — never send the generic email for it.
  if (category === 'review_request') return Response.json({ skipped: true, reason: 'Review invitations are emailed separately.' });

  const admin = getAdminClient();
  // Subcontractors get a push as well as the email. Customers never do.
  if (recipientKind === 'subcontractor') await pushSubNotification(admin, body.id);
  const logCategory = category || 'portal_notification';
  let to = null;
  let payload = null;

  try {
    if (recipientKind === 'customer') {
      if (!jobId) return Response.json({ error: 'Missing job_id for a customer notification.' }, { status: 400 });
      const { data: job } = await admin.from('jobs').select('*').eq('id', jobId).maybeSingle();
      to = job?.customer_email || job?.billing_email;
      if (!to) return Response.json({ skipped: true, reason: 'No email on file for this job.' });

      const customerAlert = ALERT_CATEGORIES.customer[category];
      payload = category === 'payment_failed'
        ? buildPaymentFailedEmail({ customerName: jobGreeting(job), projectAddress: job.project_address, declineReason: meta?.decline_reason || null })
        : customerAlert && message
          ? buildPortalAlertEmail({ recipientName: jobGreeting(job), headline: customerAlert.headline, message, ctaLabel: customerAlert.ctaLabel, ctaUrl: PORTAL_URL + customerAlert.path })
          : buildMessageReceivedEmail({ recipientName: jobGreeting(job), senderLabel: 'McLoud Construction', portalUrl: PORTAL_URL, portalLabel: 'Customer Portal' });
    } else if (recipientKind === 'subcontractor') {
      if (!companyId) return Response.json({ error: 'Missing company_id for a subcontractor notification.' }, { status: 400 });
      const { data: company } = await admin.from('companies').select('contact_email, company_name').eq('id', companyId).maybeSingle();
      to = company?.contact_email;
      if (!to) return Response.json({ skipped: true, reason: 'No email on file for this company.' });

      if (category === 'rfp_awarded' || category === 'rfp_reminder') {
        let rfpTitle = 'a request for proposal';
        let projectAddress = null;
        if (sourceId) {
          const { data: rfp } = await admin.from('rfps').select('title, jobs(project_address)').eq('id', sourceId).maybeSingle();
          if (rfp?.title) rfpTitle = rfp.title;
          projectAddress = rfp?.jobs?.project_address || null;
        }
        payload = category === 'rfp_awarded'
          ? buildRfpAwardedEmail({ companyName: company.company_name, rfpTitle, projectAddress })
          : buildRfpReminderEmail({ companyName: company.company_name, rfpTitle, projectAddress });
      } else if (ALERT_CATEGORIES.subcontractor[category] && message) {
        const alert = ALERT_CATEGORIES.subcontractor[category];
        payload = buildPortalAlertEmail({ recipientName: company.company_name, headline: alert.headline, message, ctaLabel: alert.ctaLabel, ctaUrl: SUB_PORTAL_URL + alert.path });
      } else {
        payload = buildMessageReceivedEmail({ recipientName: company.company_name, senderLabel: 'McLoud Construction', portalUrl: SUB_PORTAL_URL, portalLabel: 'Sub Portal' });
      }
    } else {
      return Response.json({ error: `Unknown recipient_kind: ${recipientKind}` }, { status: 400 });
    }

    const { provider, messageId } = await sendMail({ to, ...payload, jobId: jobId || undefined, category: logCategory });
    await logCommunication({ category: logCategory, toEmail: to, subject: payload.subject, jobId: jobId || null, sentBy: 'system (portal notification)', status: 'sent', provider, messageId });
    return Response.json({ sent: true });
  } catch (err) {
    console.error('Failed to email portal notification recipient:', err.message);
    if (to) {
      await logCommunication({ category: logCategory, toEmail: to, subject: payload?.subject || null, jobId: jobId || null, sentBy: 'system (portal notification)', status: 'failed', errorMessage: err.message });
    }
    return Response.json({ error: err.message }, { status: 500 });
  }
}
