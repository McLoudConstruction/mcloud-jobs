import { brandEmail } from './brand/email.js';
import { formatMoney } from './paymentTerms.js';

const PORTAL_URL = 'https://jobs.mcloudconstruction.com/customerportal';
const SUB_PORTAL_URL = 'https://jobs.mcloudconstruction.com/sub-portal';

// Every email uses the letter layout in lib/brand/email.js.

const DOC_TYPE_COPY = {
  proposal: { subject: 'You have a new estimate', title: 'New Estimate', body: 'a new estimate' },
  contract: { subject: 'You have a new contract', title: 'New Contract', body: 'a new contract' },
  invoice: { subject: 'You have a new invoice', title: 'New Invoice', body: 'a new invoice' },
  'project update': { subject: 'You have a new progress update', title: 'Project Update', body: 'a new progress update' },
  'change order': { subject: 'You have a new change order', title: 'New Change Order', body: 'a new change order' },
  'material selection': { subject: 'A material selection needs your input', title: 'Material Selection', body: 'a material selection to review and choose from' },
};

const noSignIn = 'No sign in is needed to open your estimate. Please keep this link to yourself.';
const isEstimateLink = url => String(url || '').includes('/p/');

// An invoice for finished work says so, and a commercial one says what is due.
function completedInvoiceEmail(firstName, url, { label, amount, due, commercial, photos, attached }) {
  const proof = !photos ? '' : attached ? ' Photos of the work are in the attached invoice.' : ' Photos of the work are with the invoice.';
  const money = formatMoney(amount);
  const owed = !due ? '' : commercial ? ` Payment of ${money} is now due.` : ` The amount due is ${money}.`;
  const { html, text } = brandEmail({
    title: 'Work completed',
    paragraphs: [`Hi ${firstName}, the work billed on ${label} is complete.${proof}${owed}`],
    cta: { label: due ? 'View invoice and pay' : 'View invoice', url: url || PORTAL_URL },
    footnote: 'Sign in with the email address this message was sent to.',
  });
  return { subject: 'Work completed: your invoice from McLoud Construction', html, text };
}

export function buildDocEmail({ customerName, docType, url, completion = null }) {
  const firstName = String(customerName || 'there').trim();
  if (docType === 'invoice' && completion) return completedInvoiceEmail(firstName, url, completion);
  const copy = DOC_TYPE_COPY[docType] || { subject: 'You have a new document', title: 'New Document', body: `a new ${docType}` };
  const subject = `${copy.subject} from McLoud Construction`;
  const estimate = docType === 'proposal';
  const { html, text } = brandEmail({
    title: estimate ? 'Your estimate is ready' : copy.title,
    paragraphs: [estimate
      ? `Hi ${firstName}, your estimate is ready. Open it to see the work, compare what is offered, and ask us anything.`
      : `Hi ${firstName}, we added ${copy.body} to your project. Open it to review, download a copy, or ask us a question.`],
    cta: { label: estimate ? 'View my estimate' : 'View my project', url: url || PORTAL_URL },
    closing: estimate ? 'If you would rather talk it through, just reply to this email or give us a call.' : '',
    footnote: estimate && isEstimateLink(url) ? noSignIn : 'Sign in with the email address this message was sent to.',
  });
  return { subject, html, text };
}

export function buildWorkOrderAttachedEmail({ contactName, projectNumber, projectAddress }) {
  const { html, text } = brandEmail({
    paragraphs: [
      `Hi ${String(contactName || 'there').trim()}, attached is a work order from McLoud Construction for project #${projectNumber}${projectAddress ? ` (${projectAddress})` : ''}.`,
      'Please reach out with any questions.',
    ],
  });
  return { subject: 'Work order from McLoud Construction', html, text };
}

export function buildNewWorkOrderEmail({ companyName, description, notes, projectAddress }) {
  const { html, text } = brandEmail({
    paragraphs: [
      `Hi ${companyName || 'there'}, a new work order is ready for your review${projectAddress ? ` at ${projectAddress}` : ''}.`,
      description || '',
      String(notes || '').replace(/\r\n/g, '\n'),
    ],
    cta: { label: 'Review work order', url: SUB_PORTAL_URL },
    footnote: 'Sign in with the email address this message was sent to.',
  });
  return { subject: 'New work order to review from McLoud Construction', html, text };
}

export function buildRfpEmail({ companyName, title, description, projectAddress }) {
  const { html, text } = brandEmail({
    paragraphs: [
      `Hi ${companyName || 'there'}, McLoud Construction would like a proposal from you for ${title}${projectAddress ? ` at ${projectAddress}` : ''}.`,
      description || '',
      'This is a request for a bid, not an assigned job. Nothing is committed until it is awarded.',
    ],
    cta: { label: 'Review and submit a proposal', url: `${SUB_PORTAL_URL}/rfps` },
    footnote: 'Sign in with the email address this message was sent to.',
  });
  return { subject: `New request for proposal from McLoud Construction: ${title}`, html, text };
}

export function buildSubApplicationDeclinedEmail({ companyName, reason }) {
  const greeting = companyName ? `Hi ${companyName} team,` : 'Hi there,';
  const { html, text } = brandEmail({
    paragraphs: [
      `${greeting} thank you for taking the time to apply. After review, we do not think we are the best fit right now.`,
      reason ? `Reason: ${reason}` : '',
      'We appreciate your interest. Please reach back out if your circumstances change.',
    ],
  });
  return { subject: 'Update on your subcontractor application', html, text };
}

export function buildSubInviteEmail({ applyUrl, companyHint }) {
  const subject = 'Apply to be a McLoud Construction subcontractor';
  const greeting = companyHint ? `Hi ${companyHint} team,` : 'Hi there,';
  const { html, text } = brandEmail({
    paragraphs: [
      `${greeting} McLoud Construction would like to set you up as a subcontractor.`,
      'The application takes a few minutes, with no account or password needed.',
      'If you are approved, we will then ask for your W-9, insurance certificates, trade license and a signed subcontractor agreement.',
    ],
    cta: { label: 'Start your application', url: applyUrl },
    footnote: 'This link is just for you, so please do not forward it. Reply to this email with any questions.',
  });
  return { subject, html, text };
}

export function buildFollowupEmail({ contactName, project }) {
  const firstName = String(contactName || 'there').trim();
  const subject = 'Following up from McLoud Construction';
  const projectLine = project ? ` about ${project}` : '';
  const { html, text } = brandEmail({
    title: 'Just checking in',
    paragraphs: [`Hi ${firstName}, we wanted to follow up on our conversation${projectLine}. No pressure at all. Let us know if you have any questions, or if you would like to move forward.`],
    signoff: 'Kind regards,\nStachys, McLoud Construction',
  });
  return { subject, html, text };
}

// Sent when a customer shares their estimate by email. The wording is fixed:
// nothing typed by the sender goes into the message.
export function buildFamilyShareEmail({ senderName, url, expiresLabel }) {
  const who = String(senderName || '').trim() || 'A McLoud Construction customer';
  const { html, text } = brandEmail({
    title: 'An estimate was shared with you',
    paragraphs: [`${who} would like you to look over their project estimate from McLoud Construction.`, 'You can read it, including prices, and leave comments. You cannot make selections, approve, sign or pay.'],
    cta: { label: 'View the estimate', url },
    footnote: `This link works through ${expiresLabel}. If you were not expecting this, you can ignore this email.`,
  });
  return { subject: `${who} shared an estimate with you`, html, text };
}

export function buildEstimateExpiringEmail({ customerName, jobType, validUntilLabel, estimateUrl }) {
  const firstName = String(customerName || 'there').trim();
  const subject = `Your estimate is valid through ${validUntilLabel}`;
  const projectLine = jobType ? ` for your ${jobType.toLowerCase()} project` : '';
  const { html, text } = brandEmail({
    title: 'Your estimate expires soon',
    paragraphs: [
      `Hi ${firstName}, the price on your estimate${projectLine} is valid through ${validUntilLabel}.`,
      'If you have questions before deciding, you can book a 10 minute call with us from your estimate, or just reply to this email.',
    ],
    cta: { label: 'View my estimate', url: estimateUrl || PORTAL_URL },
    footnote: isEstimateLink(estimateUrl) ? noSignIn : 'Sign in with the email address this message was sent to.',
  });
  return { subject, html, text };
}

export function buildCallBookedEmail({ customerName, whenLabel, phone }) {
  const firstName = String(customerName || 'there').trim();
  const { html, text } = brandEmail({
    title: 'Your call is booked',
    paragraphs: [`Hi ${firstName}, we will call you ${whenLabel} at ${phone}. Reply to this email if you need a different time.`],
  });
  return { subject: `Your call with McLoud Construction: ${whenLabel}`, html, text };
}

export function buildProposalFollowupEmail({ customerName, jobType, followupNumber, validUntilLabel, estimateUrl }) {
  const firstName = String(customerName || 'there').trim();
  const subject = 'Following up on your estimate from McLoud Construction';
  const projectLine = jobType ? ` for your ${jobType.toLowerCase()} project` : '';
  // The wording stays the same for every follow-up in the sequence.
  const { html, text } = brandEmail({
    title: 'Checking in on your estimate',
    paragraphs: [
      `Hi ${firstName}, we wanted to follow up on the estimate we sent you${projectLine}. No pressure at all. Let us know if you have any questions, or if you would like to move forward.`,
      validUntilLabel ? `Your estimate is valid through ${validUntilLabel}.` : '',
    ],
    cta: { label: 'View my estimate', url: estimateUrl || PORTAL_URL },
    signoff: 'Kind regards,\nStachys, McLoud Construction',
  });
  return { subject, html, text };
}

export function buildMandatoryChangeOrderEmail({ customerName, amountLabel, description, workStopped, reminderNumber, url }) {
  const firstName = String(customerName || 'there').trim();
  const subject = workStopped ? 'Action needed: a required change order is holding up your project' : 'A required change order is waiting for your approval';
  const { html, text } = brandEmail({
    title: workStopped ? 'Work is paused until you approve' : 'Please approve your change order',
    paragraphs: [
      reminderNumber > 1 ? `Hi ${firstName}, this is a reminder about the change order we sent you.` : `Hi ${firstName}, we sent you a change order that is required to continue the work.`,
      description ? `The change: ${description}` : '',
      workStopped ? 'We cannot continue on your project until you approve it, so a quick review keeps your schedule moving.' : 'It only takes a minute to review and approve.',
      'If anything looks off, you can send us a question right from the change order page, or call our office at (816) 434-0517.',
    ],
    rows: amountLabel ? [['Change order amount', amountLabel]] : [],
    cta: { label: 'Review and approve', url: url || PORTAL_URL },
    signoff: 'Kind regards,\nStachys, McLoud Construction',
  });
  return { subject, html, text };
}

export function buildSelectionReminderEmail({ customerName, title, daysLeft, url }) {
  const firstName = String(customerName || 'there').trim();
  const subject = daysLeft === 0 ? `Please pick your ${title} today` : `Your ${title} choice is due in 2 days`;
  const { html, text } = brandEmail({
    title: daysLeft === 0 ? 'Time to pick' : 'A choice is coming due',
    paragraphs: [
      `Hi ${firstName}, we need your pick on ${title} so we can order it in time for your project.`,
      'Each option shows its price effect, and you can change your pick until we place the order.',
    ],
    cta: { label: 'Choose now', url: url || PORTAL_URL },
    footnote: 'Questions? Reply to this email or call our office at (816) 434-0517.',
    signoff: 'Kind regards,\nStachys, McLoud Construction',
  });
  return { subject, html, text };
}

export function buildChangeOrderApprovedEmail({ customerName, amountLabel, totalLabel, description, approvedLabel }) {
  const firstName = String(customerName || 'there').trim();
  const subject = 'Your approved change order from McLoud Construction';
  const { html, text } = brandEmail({
    title: 'Change order approved',
    paragraphs: [
      `Hi ${firstName}, thank you. We received your approval${approvedLabel ? ` on ${approvedLabel}` : ''}. A PDF copy with your signature and the approval record is attached for your files.`,
      description ? `The change: ${description}` : '',
    ],
    rows: [amountLabel && ['Change order amount', amountLabel], totalLabel && ['New project total', totalLabel]].filter(Boolean),
    footnote: 'Questions? Reply to this email or call our office at (816) 434-0517.',
    signoff: 'Kind regards,\nStachys, McLoud Construction',
  });
  return { subject, html, text };
}

// Sign in link for a subcontractor, including the Sub Portal's own
// "Email me a link" button (see /api/portal/magic-link).
function subPortalInviteEmail({ customerName, actionLink, portalLabel }) {
  const firstName = String(customerName || 'there').trim();
  const { html, text } = brandEmail({
    paragraphs: [`Hi ${firstName}, open your McLoud Construction ${portalLabel} with the button below.`],
    cta: { label: 'Sign in to my portal', url: actionLink },
    footnote: 'This link is unique to you and expires soon. If it has stopped working, ask us to send it again.',
  });
  return { subject: `Your McLoud Construction ${portalLabel}`, html, text };
}

// Sent for a customer's FIRST-ever portal invite, before they have any
// account at all — distinct from buildPortalInviteEmail, which is a plain
// "sign in" link for someone already set up. This one frames the action as
// account creation and states the expiry concretely, since a customer who
// hasn't used the portal before has no context for what a stale link means.
export function buildPortalActivationEmail({ customerName, actionLink, projectLabel }) {
  const firstName = String(customerName || 'there').trim();
  // The subject and body name the real project rather than asking for an
  // account action, which mail filters treat as phishing.
  const subject = projectLabel
    ? `Your McLoud Construction project portal is ready: ${projectLabel}`
    : 'Your McLoud Construction project portal is ready';
  const { html, text } = brandEmail({
    title: 'Your project portal',
    paragraphs: [
      `Hi ${firstName}, we opened a project portal for you. Your estimates, contracts, updates, and invoices are all kept there.`,
      projectLabel ? `Project: ${projectLabel}` : '',
    ],
    cta: { label: 'Open my project portal', url: actionLink },
    footnote: 'The first time you open it you will choose how to sign in. This link is for you only and is good for 7 days. If it stops working, reply to this email and we will send a new one.',
  });
  return { subject, html, text };
}

export function buildStaffResetEmail({ fullName, actionLink }) {
  const firstName = String(fullName || 'there').trim();
  const { html, text } = brandEmail({
    paragraphs: [`Hi ${firstName}, choose a new McLoud Jobs password with the button below.`],
    cta: { label: 'Reset my password', url: actionLink },
    footnote: 'This link works once and expires soon. If you did not ask for it, you can ignore this message.',
  });
  return { subject: 'Reset your McLoud Jobs password', html, text };
}

export function buildStaffInviteEmail({ fullName, roleLabel, actionLink }) {
  const firstName = String(fullName || 'there').trim();
  const { html, text } = brandEmail({
    paragraphs: [`Hi ${firstName}, you have been added to McLoud Jobs as a ${roleLabel}. Set your password and sign in with the button below.`],
    cta: { label: 'Set up my account', url: actionLink },
    footnote: 'This link is unique to you and expires soon. If it has stopped working, ask an owner to resend your invite.',
  });
  return { subject: 'Your McLoud Jobs staff account', html, text };
}

// Sent to the owner (Settings, Email and alerts, "Send to") the moment a
// notification-level event happens anywhere in the app — a contract
// signed, a work order accepted, and similar. Deliberately plain: this is
// an internal alert, not a customer-facing message, so it skips the
// portal-link button the other templates have and just states the event.
export function buildOwnerNotificationEmail({ message, jobNumber }) {
  const subject = jobNumber ? `${message} [Project #${jobNumber}]` : message;
  const { html, text } = brandEmail({
    paragraphs: [message, jobNumber ? `Project #${jobNumber}` : ''],
    footnote: 'Sent because of an alert in McLoud Jobs. Change or turn off this email in Settings, Email and alerts.',
    signoff: '',
  });
  return { subject, html, text };
}

// Sent the moment a subcontractor application hits the public apply
// form (app/api/public/subcontractor-application/route.js) — separate
// from buildSubApplicationApprovedEmail/DeclinedEmail, which come later
// once the office actually reviews it. This one just confirms receipt so
// an applicant isn't left wondering whether the form worked.
export function buildSubApplicationReceivedEmail({ companyName }) {
  const greeting = companyName ? `Hi ${companyName} team,` : 'Hi there,';
  const { html, text } = brandEmail({
    paragraphs: [`${greeting} thanks for applying to work with McLoud Construction. We have your information and will get back to you soon.`],
  });
  return { subject: 'We received your application to McLoud Construction', html, text };
}

function subMessageReceivedEmail({ recipientName, senderLabel, portalUrl, portalLabel }) {
  const firstName = String(recipientName || 'there').trim();
  const { html, text } = brandEmail({
    paragraphs: [`Hi ${firstName}, you have a new message from ${senderLabel}. Visit your ${portalLabel} to see it.`],
    cta: { label: 'View message', url: portalUrl },
  });
  return { subject: `New message from ${senderLabel}`, html, text };
}

export function buildRfpAwardedEmail({ companyName, rfpTitle, projectAddress }) {
  const greeting = companyName ? `Hi ${companyName} team,` : 'Hi there,';
  const { html, text } = brandEmail({
    paragraphs: [`${greeting} congratulations, you have been awarded ${rfpTitle}${projectAddress ? ` at ${projectAddress}` : ''}. Visit your Sub Portal for next steps.`],
    cta: { label: 'View in Sub Portal', url: `${SUB_PORTAL_URL}/rfps` },
  });
  return { subject: `You've been awarded "${rfpTitle}"`, html, text };
}

// One-time nudge for an RFP recipient who hasn't submitted a proposal
// yet — fired by the daily cron's RFP reminder block (see
// /api/cron/daily-automations), via a portal_notifications insert that
// the notification-created webhook turns into this email, same fan-out
// as buildRfpAwardedEmail above.
export function buildRfpReminderEmail({ companyName, rfpTitle, projectAddress }) {
  const greeting = companyName ? `Hi ${companyName} team,` : 'Hi there,';
  const { html, text } = brandEmail({
    paragraphs: [`${greeting} a quick reminder to submit your proposal for ${rfpTitle}${projectAddress ? ` at ${projectAddress}` : ''}. The opportunity is still open.`],
    cta: { label: 'Review and submit a proposal', url: `${SUB_PORTAL_URL}/rfps` },
  });
  return { subject: `Reminder: proposal requested for "${rfpTitle}"`, html, text };
}

// Fires right away off the Stripe payment_intent.payment_failed webhook
// — the point is the customer hears about a failed payment as soon as
// the app itself knows, rather than only finding out when the invoice
// is still showing due later.
export function buildPaymentFailedEmail({ customerName, projectAddress, declineReason }) {
  const firstName = String(customerName || 'there').trim();
  const subject = 'Your payment could not be processed';
  const { html, text } = brandEmail({
    title: 'Payment not successful',
    paragraphs: [
      `Hi ${firstName}, we could not process your recent payment${projectAddress ? ` for your project at ${projectAddress}` : ''}.`,
      declineReason ? `Reason given: ${declineReason}` : '',
      'Nothing was charged. Open your project portal to try again or use a different payment method.',
    ],
    cta: { label: 'Try again', url: PORTAL_URL },
  });
  return { subject, html, text };
}

export function buildScheduleReminderEmail({ customerName, projectAddress, scheduledStartDate, daysOut }) {
  const firstName = String(customerName || 'there').trim();
  const dateLabel = new Date(scheduledStartDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const subject = daysOut === 1
    ? 'Your project starts tomorrow: McLoud Construction'
    : 'Your project starts in a week: McLoud Construction';
  const timeframe = daysOut === 1 ? 'tomorrow' : 'in one week';
  const { html, text } = brandEmail({
    title: daysOut === 1 ? 'Starting tomorrow' : 'Starting next week',
    paragraphs: [`Hi ${firstName}, a reminder that work on your project${projectAddress ? ` at ${projectAddress}` : ''} is scheduled to begin ${timeframe}, on ${dateLabel}. Check your project details, or reach out if anything has changed on your end.`],
    cta: { label: 'View my project', url: PORTAL_URL },
  });
  return { subject, html, text };
}

// One template for the many short "something needs your attention" portal
// notifications to subcontractors. The message is the same sentence shown on
// the portal bell, so the email and the bell never disagree.
function subPortalAlertEmail({ recipientName, headline, message, ctaLabel, ctaUrl }) {
  const { html, text } = brandEmail({
    paragraphs: [`${recipientName ? `Hi ${recipientName},` : 'Hi there,'} ${message}`],
    cta: { label: ctaLabel, url: ctaUrl },
  });
  return { subject: `${headline}: McLoud Construction`, html, text };
}

// Private review invitation (migration 138). The link goes to the in-platform
// review page — Google is only offered there, after the customer has rated.
// `reminder` swaps in a shorter, softer variant for the one follow-up.
export function buildReviewInviteEmail({ customerName, reviewUrl, projectLabel, reminder = false }) {
  const firstName = String(customerName || 'there').trim();
  const what = projectLabel ? `your ${String(projectLabel).toLowerCase()} project` : 'your project';
  const subject = reminder ? 'A quick favor: how did we do?' : 'How did we do on your project?';
  const { html, text } = brandEmail({
    title: 'How did we do?',
    paragraphs: [reminder
      ? `Hi ${firstName}, a gentle reminder that we would value your feedback on ${what}. It takes about a minute.`
      : `Hi ${firstName}, thank you for trusting us with ${what}. We would value your honest feedback. It takes about a minute and goes straight to our team.`],
    cta: { label: 'Share your feedback', url: reviewUrl },
    footnote: 'Thank you for choosing McLoud Construction.',
  });
  return { subject, html, text };
}

// The three messages below go to customers and subcontractors alike, with
// wording for each.
export function buildPortalInviteEmail(input) {
  if (/sub/i.test(input.portalLabel || '')) return subPortalInviteEmail(input);
  const firstName = String(input.customerName || 'there').trim();
  const { html, text } = brandEmail({
    title: 'Your sign-in link',
    paragraphs: [`Hi ${firstName}, open your McLoud Construction project portal with the button below.`],
    cta: { label: 'Sign in to my portal', url: input.actionLink },
    footnote: 'This link is unique to you and expires soon. If it has stopped working, ask us to send it again.',
  });
  return { subject: 'Your McLoud Construction project portal', html, text };
}

export function buildMessageReceivedEmail(input) {
  if (/sub/i.test(input.portalLabel || '')) return subMessageReceivedEmail(input);
  const firstName = String(input.recipientName || 'there').trim();
  const { html, text } = brandEmail({
    title: 'New message',
    paragraphs: [`Hi ${firstName}, you have a new message from ${input.senderLabel}.`],
    cta: { label: 'View message', url: input.portalUrl },
  });
  return { subject: `New message from ${input.senderLabel}`, html, text };
}

export function buildPortalAlertEmail(input) {
  if (/\/sub-portal/.test(input.ctaUrl || '')) return subPortalAlertEmail(input);
  const { html, text } = brandEmail({
    title: input.headline,
    paragraphs: [`${input.recipientName ? `Hi ${input.recipientName},` : 'Hi there,'} ${input.message}`],
    cta: { label: input.ctaLabel, url: input.ctaUrl },
  });
  return { subject: `${input.headline}: McLoud Construction`, html, text };
}
