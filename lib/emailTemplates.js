import { brandEmail } from './brand/email.js';

const PORTAL_URL = 'https://jobs.mcloudconstruction.com/customerportal';
const SUB_PORTAL_URL = 'https://jobs.mcloudconstruction.com/sub-portal';

// Every template below uses {{LOGO_URL}} and {{BRAND_COLOR}} placeholders
// instead of a hardcoded logo/color — these used to point at a static
// file and a fixed hex that never reflected whatever was actually
// uploaded/set in Settings → Branding. sendMail() (lib/sendMail.js) fills
// them in right before sending, from the live app_settings row, falling
// back to the same McLoud brown/logo these constants used to hardcode if
// nothing's configured yet. Keep using these two tokens in any new
// template rather than a literal URL or hex.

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

export function buildDocEmail({ customerName, docType, url }) {
  const firstName = String(customerName || 'there').trim();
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

export function buildNewWorkOrderEmail({ companyName, description, notes, projectAddress }) {
  const safeNotes = String(notes || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>');
  const subject = 'New work order to review — McLoud Construction';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">New Work Order</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 10px;">
        Hi ${companyName || 'there'}, a new work order is ready for your review${projectAddress ? ` at ${projectAddress}` : ''}.
      </p>
      ${description ? `<p style="font-size: 14px; font-weight: 700; color: #221f16; line-height: 1.6; margin: 0 0 ${safeNotes ? 8 : 26}px;">${description}</p>` : ''}
      ${safeNotes ? `<p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;">${safeNotes}</p>` : ''}
      <a href="${SUB_PORTAL_URL}" style="display: inline-block; background: {{BRAND_COLOR}}; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 13px 26px; border-radius: 6px;">
        Review Work Order
      </a>
      <p style="font-size: 12px; color: #8a8471; line-height: 1.6; margin: 26px 0 4px;">
        Sign in with the email address this message was sent to.
      </p>
      <p style="font-size: 12px; color: #8a8471; margin: 0;">McLoud Construction</p>
    </div>
  `;

  const text = `New Work Order\n\nHi ${companyName || 'there'}, a new work order is ready for your review${projectAddress ? ` at ${projectAddress}` : ''}.\n${description || ''}${notes ? `\n\n${notes}` : ''}\n\nSign in at jobs.mcloudconstruction.com/sub-portal using the email address this message was sent to.\n\nMcLoud Construction`;

  return { subject, html, text };
}

export function buildRfpEmail({ companyName, title, description, projectAddress }) {
  const subject = `New request for proposal — ${title} — McLoud Construction`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">New Request for Proposal</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 10px;">
        Hi ${companyName || 'there'}, McLoud Construction would like a proposal from you for <strong>${title}</strong>${projectAddress ? ` at ${projectAddress}` : ''}.
      </p>
      ${description ? `<p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;">${description}</p>` : ''}
      <p style="font-size: 12.5px; color: #8a8471; line-height: 1.6; margin: 0 0 26px;">
        This is a request for a bid, not an assigned job — nothing is committed until it's awarded.
      </p>
      <a href="${SUB_PORTAL_URL}/rfps" style="display: inline-block; background: {{BRAND_COLOR}}; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 13px 26px; border-radius: 6px;">
        Review &amp; Submit Proposal
      </a>
      <p style="font-size: 12px; color: #8a8471; line-height: 1.6; margin: 26px 0 4px;">
        Sign in with the email address this message was sent to.
      </p>
      <p style="font-size: 12px; color: #8a8471; margin: 0;">McLoud Construction</p>
    </div>
  `;

  const text = `New Request for Proposal\n\nHi ${companyName || 'there'}, McLoud Construction would like a proposal from you for ${title}${projectAddress ? ` at ${projectAddress}` : ''}.\n${description || ''}\n\nThis is a request for a bid, not an assigned job — nothing is committed until it's awarded.\n\nSign in at jobs.mcloudconstruction.com/sub-portal/rfps using the email address this message was sent to.\n\nMcLoud Construction`;

  return { subject, html, text };
}

export function buildSubApplicationApprovedEmail({ companyName }) {
  const subject = "You're approved — let's get to work!";
  const greeting = companyName ? `Hi ${companyName} team,` : 'Hi there,';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">You've Been Approved!</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;">
        ${greeting} great news — your subcontractor application has been approved. We're excited to work with you.
        You're now set up in our system, and we'll be in touch as soon as we have a project that's a good fit.
      </p>
      <p style="font-size: 12px; color: #8a8471; margin: 0;">McLoud Construction</p>
    </div>
  `;

  const text = `You've Been Approved!\n\n${greeting} great news — your subcontractor application has been approved. We're excited to work with you. You're now set up in our system, and we'll be in touch as soon as we have a project that's a good fit.\n\nMcLoud Construction`;

  return { subject, html, text };
}

export function buildSubApplicationDeclinedEmail({ companyName, reason }) {
  const subject = 'Update on your subcontractor application';
  const greeting = companyName ? `Hi ${companyName} team,` : 'Hi there,';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">Thanks for Applying</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 18px;">
        ${greeting} thank you for taking the time to apply. After review, we don't think we're the best fit right now.
      </p>
      ${reason ? `<p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;"><b>Reason:</b> ${reason}</p>` : ''}
      <p style="font-size: 13px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;">
        We appreciate your interest and encourage you to reach back out if your circumstances change.
      </p>
      <p style="font-size: 12px; color: #8a8471; margin: 0;">McLoud Construction</p>
    </div>
  `;

  const text = `Thanks for Applying\n\n${greeting} thank you for taking the time to apply. After review, we don't think we're the best fit right now.\n${reason ? `\nReason: ${reason}\n` : ''}\nWe appreciate your interest and encourage you to reach back out if your circumstances change.\n\nMcLoud Construction`;

  return { subject, html, text };
}

export function buildSubInviteEmail({ applyUrl, companyHint }) {
  const subject = 'You\'re invited to submit your subcontractor documentation — McLoud Construction';
  const greeting = companyHint ? `Hi ${companyHint} team,` : 'Hi there,';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">Subcontractor Application</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;">
        ${greeting} McLoud Construction would like to get you set up as a subcontractor. Click below to submit your company
        information along with your W9 and Certificate of Insurance — it only takes a few minutes, and there's no account or
        password needed.
      </p>
      <a href="${applyUrl}" style="display: inline-block; background: {{BRAND_COLOR}}; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 13px 26px; border-radius: 6px;">
        Submit My Information
      </a>
      <p style="font-size: 12px; color: #8a8471; line-height: 1.6; margin: 26px 0 4px;">
        This link is unique to you — please don't forward it. Reach out if you have any questions.
      </p>
      <p style="font-size: 12px; color: #8a8471; margin: 0;">McLoud Construction</p>
    </div>
  `;

  const text = `Subcontractor Application\n\n${greeting} McLoud Construction would like to get you set up as a subcontractor. Use the link below to submit your company information along with your W9 and Certificate of Insurance — it only takes a few minutes, and there's no account or password needed.\n\n${applyUrl}\n\nThis link is unique to you — please don't forward it.\n\nMcLoud Construction`;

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

// portalLabel lets this same "here's a sign-in link" template serve both
// the customer portal (default) and the Sub Portal's own self-service
// "Email me a link" button (see /api/portal/magic-link) without a second
// near-identical template to maintain.
function subPortalInviteEmail({ customerName, actionLink, portalLabel = 'project portal' }) {
  const firstName = String(customerName || 'there').trim();
  const subject = `Your McLoud Construction ${portalLabel}`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">Your Sign-In Link</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;">
        Hi ${firstName}, click below to sign in to your McLoud Construction ${portalLabel} — everything about your
        project lives there in one place.
      </p>
      <a href="${actionLink}" style="display: inline-block; background: {{BRAND_COLOR}}; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 13px 26px; border-radius: 6px;">
        Sign In to My Portal
      </a>
      <p style="font-size: 12px; color: #8a8471; line-height: 1.6; margin: 26px 0 4px;">
        This link is unique to you and expires soon — if it's stopped working, just ask us to resend it.
      </p>
      <p style="font-size: 12px; color: #8a8471; margin: 0;">McLoud Construction</p>
    </div>
  `;

  const text = `Your Sign-In Link\n\nHi ${firstName}, sign in to your McLoud Construction ${portalLabel} here:\n\n${actionLink}\n\nThis link is unique to you and expires soon — if it's stopped working, just ask us to resend it.\n\nMcLoud Construction`;

  return { subject, html, text };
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

export function buildStaffInviteEmail({ fullName, roleLabel, actionLink }) {
  const firstName = String(fullName || 'there').trim();
  const subject = 'Your McLoud Jobs staff account';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">You're Invited</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 10px;">
        Hi ${firstName}, you've been added to McLoud Jobs as a <strong>${roleLabel}</strong>. Click below to set your
        password and sign in.
      </p>
      <a href="${actionLink}" style="display: inline-block; background: {{BRAND_COLOR}}; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 13px 26px; border-radius: 6px; margin-top: 16px;">
        Set Up My Account
      </a>
      <p style="font-size: 12px; color: #8a8471; line-height: 1.6; margin: 26px 0 4px;">
        This link is unique to you and expires soon — if it's stopped working, ask an owner to resend your invite.
      </p>
      <p style="font-size: 12px; color: #8a8471; margin: 0;">McLoud Construction</p>
    </div>
  `;

  const text = `You're Invited\n\nHi ${firstName}, you've been added to McLoud Jobs as a ${roleLabel}. Set up your account here:\n\n${actionLink}\n\nThis link is unique to you and expires soon — if it's stopped working, ask an owner to resend your invite.\n\nMcLoud Construction`;

  return { subject, html, text };
}

// Sent to the owner (Settings → Automation → "Send to") the moment a
// notification-level event happens anywhere in the app — a contract
// signed, a work order accepted, and similar. Deliberately plain: this is
// an internal alert, not a customer-facing message, so it skips the
// portal-link button the other templates have and just states the event.
export function buildOwnerNotificationEmail({ message, jobNumber }) {
  const subject = jobNumber ? `${message} [Project #${jobNumber}]` : message;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">New Notification</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 8px;">${message}</p>
      ${jobNumber ? `<p style="font-size: 12.5px; color: #8a8471; margin: 0 0 26px;">Project #${jobNumber}</p>` : ''}
      <p style="font-size: 12px; color: #8a8471; margin: 26px 0 0;">
        McLoud Jobs — sent because a notification-level event happened on the platform. Change or turn off this
        email in Settings → Automation.
      </p>
    </div>
  `;

  const text = `New Notification\n\n${message}${jobNumber ? `\n\nProject #${jobNumber}` : ''}\n\nMcLoud Jobs — sent because a notification-level event happened on the platform. Change or turn off this email in Settings → Automation.`;

  return { subject, html, text };
}

// Sent the moment a subcontractor application hits the public apply
// form (app/api/public/subcontractor-application/route.js) — separate
// from buildSubApplicationApprovedEmail/DeclinedEmail, which come later
// once the office actually reviews it. This one just confirms receipt so
// an applicant isn't left wondering whether the form worked.
export function buildSubApplicationReceivedEmail({ companyName }) {
  const subject = "We've received your application — McLoud Construction";
  const greeting = companyName ? `Hi ${companyName} team,` : 'Hi there,';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">Application Received</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;">
        ${greeting} thanks for applying to work with McLoud Construction. We've received your information and will
        get back to you soon.
      </p>
      <p style="font-size: 12px; color: #8a8471; margin: 0;">McLoud Construction</p>
    </div>
  `;

  const text = `Application Received\n\n${greeting} thanks for applying to work with McLoud Construction. We've received your information and will get back to you soon.\n\nMcLoud Construction`;

  return { subject, html, text };
}

// portalUrl/portalLabel let one template cover all three inboxes a
// "you have a message" notification can go to — the office doesn't get
// this one (their existing bell already covers it), so this only ever
// renders for a customer or a subcontractor.
function subMessageReceivedEmail({ recipientName, senderLabel, portalUrl, portalLabel }) {
  const firstName = String(recipientName || 'there').trim();
  const subject = `New message from ${senderLabel}`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">New Message</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;">
        Hi ${firstName}, you received a new message from ${senderLabel}. Visit your ${portalLabel} to see it.
      </p>
      <a href="${portalUrl}" style="display: inline-block; background: {{BRAND_COLOR}}; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 13px 26px; border-radius: 6px;">
        View Message
      </a>
      <p style="font-size: 12px; color: #8a8471; margin: 26px 0 0;">McLoud Construction</p>
    </div>
  `;

  const text = `New Message\n\nHi ${firstName}, you received a new message from ${senderLabel}. Visit your ${portalLabel} to see it:\n\n${portalUrl}\n\nMcLoud Construction`;

  return { subject, html, text };
}

export function buildRfpAwardedEmail({ companyName, rfpTitle, projectAddress }) {
  const subject = `You've been awarded "${rfpTitle}"`;
  const greeting = companyName ? `Hi ${companyName} team,` : 'Hi there,';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">You've Been Awarded the Job</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;">
        ${greeting} congratulations — you've been awarded <strong>${rfpTitle}</strong>${projectAddress ? ` at ${projectAddress}` : ''}.
        Visit your Sub Portal for next steps.
      </p>
      <a href="${SUB_PORTAL_URL}/rfps" style="display: inline-block; background: {{BRAND_COLOR}}; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 13px 26px; border-radius: 6px;">
        View in Sub Portal
      </a>
      <p style="font-size: 12px; color: #8a8471; margin: 26px 0 0;">McLoud Construction</p>
    </div>
  `;

  const text = `You've Been Awarded the Job\n\n${greeting} congratulations — you've been awarded ${rfpTitle}${projectAddress ? ` at ${projectAddress}` : ''}. Visit your Sub Portal for next steps:\n\n${SUB_PORTAL_URL}/rfps\n\nMcLoud Construction`;

  return { subject, html, text };
}

// One-time nudge for an RFP recipient who hasn't submitted a proposal
// yet — fired by the daily cron's RFP reminder block (see
// /api/cron/daily-automations), via a portal_notifications insert that
// the notification-created webhook turns into this email, same fan-out
// as buildRfpAwardedEmail above.
export function buildRfpReminderEmail({ companyName, rfpTitle, projectAddress }) {
  const subject = `Reminder: proposal requested for "${rfpTitle}"`;
  const greeting = companyName ? `Hi ${companyName} team,` : 'Hi there,';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">Proposal Reminder</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;">
        ${greeting} just a quick reminder to submit your proposal for <strong>${rfpTitle}</strong>${projectAddress ? ` at ${projectAddress}` : ''} — this is still an open opportunity.
      </p>
      <a href="${SUB_PORTAL_URL}/rfps" style="display: inline-block; background: {{BRAND_COLOR}}; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 13px 26px; border-radius: 6px;">
        Review &amp; Submit Proposal
      </a>
      <p style="font-size: 12px; color: #8a8471; margin: 26px 0 0;">McLoud Construction</p>
    </div>
  `;

  const text = `Proposal Reminder\n\n${greeting} just a quick reminder to submit your proposal for ${rfpTitle}${projectAddress ? ` at ${projectAddress}` : ''} — this is still an open opportunity.\n\n${SUB_PORTAL_URL}/rfps\n\nMcLoud Construction`;

  return { subject, html, text };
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

function escapeHtml(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// One template for the many short "something needs your attention" portal
// notifications (compliance reminders, lien waiver requests, punch items,
// schedule changes, ...). The message text is the same sentence already
// shown on the recipient's portal bell, so the email and the bell never
// disagree. Text is HTML-escaped — messages can contain user-entered text.
function subPortalAlertEmail({ recipientName, headline, message, ctaLabel, ctaUrl }) {
  const subject = `${headline} — McLoud Construction`;
  const greeting = recipientName ? `Hi ${escapeHtml(recipientName)},` : 'Hi there,';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 8px;">
      <img src="{{LOGO_URL}}" alt="McLoud Construction" width="76" height="44" style="height:44px; width:auto; margin-bottom: 28px; border:0;" />
      <h1 style="font-size: 21px; font-weight: 700; color: #221f16; margin: 0 0 14px;">${escapeHtml(headline)}</h1>
      <p style="font-size: 14px; color: #4a4436; line-height: 1.6; margin: 0 0 26px;">
        ${greeting} ${escapeHtml(message)}
      </p>
      <a href="${escapeHtml(ctaUrl)}" style="display: inline-block; background: {{BRAND_COLOR}}; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 13px 26px; border-radius: 6px;">
        ${escapeHtml(ctaLabel)}
      </a>
      <p style="font-size: 12px; color: #8a8471; margin: 26px 0 0;">McLoud Construction</p>
    </div>
  `;

  const text = `${headline}\n\n${recipientName ? `Hi ${recipientName},` : 'Hi there,'} ${message}\n\n${ctaLabel}: ${ctaUrl}\n\nMcLoud Construction`;

  return { subject, html, text };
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

// The three messages below go to customers and subcontractors alike. Customers
// get the client design; subcontractor messages are unchanged.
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
