// The two emails that start a subcontractor's paperwork: one to the sub, one to
// their insurance agent.
import { brandEmail, SITE_URL } from './brand/email.js';
import { itemAsk, AGENT_TYPES } from './subOnboarding.js';

export const SUB_LOGIN_URL = `${SITE_URL}/sub-portal/login`;
export const agentUploadUrl = token => `${SITE_URL}/coi-upload/${token}`;

const list = items => items.map(k => `• ${itemAsk(k)}`).join('\n');

export function buildSubWelcomeEmail({ companyName, items, hasAgent = false }) {
  const paragraphs = [
    `Hi ${companyName ? `${companyName} team` : 'there'}, your subcontractor application is approved. We are glad to have you.`,
    `Before we can send you work, we need these from you:\n${list(items)}`,
    'Everything is done in your subcontractor portal. Sign in with this email address and open Company. You can upload documents and sign the agreement there.',
    ...(hasAgent && items.some(k => AGENT_TYPES.includes(k)) ? ['We also asked your insurance agent to send the certificates, so check with them if one is slow to arrive.'] : []),
  ];
  const { html, text } = brandEmail({ paragraphs, cta: { label: 'Open my portal', url: SUB_LOGIN_URL } });
  return { subject: 'You are approved. A few documents to finish', html, text };
}

export function buildCoiAgentEmail({ subName, agentName, items, uploadUrl, reminder = false }) {
  const wanted = items.filter(k => AGENT_TYPES.includes(k));
  const paragraphs = [
    `Hi ${agentName || 'there'}, ${reminder ? 'a reminder that we are still waiting on' : 'we are requesting'} certificates of insurance for your client ${subName}.`,
    `Needed:\n${list(wanted)}`,
    'Please list McLoud Contracting, LLC as certificate holder, and as additional insured on General Liability for ongoing and completed operations. Our subcontractor agreement asks for General Liability of $1,000,000 each occurrence and $2,000,000 aggregate, employer\'s liability of $500,000 and auto liability of $1,000,000 combined single limit.',
    'You can upload the certificates with the button below. No account is needed.',
  ];
  const { html, text } = brandEmail({ paragraphs, cta: { label: 'Upload certificates', url: uploadUrl }, footnote: 'This private link works for 90 days.' });
  return { subject: `${reminder ? 'Reminder: certificate' : 'Certificate'} of insurance request for ${subName}`, html, text };
}
