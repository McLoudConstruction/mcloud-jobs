import { createClient } from '@supabase/supabase-js';
import { blockNonStaff } from '../../../../lib/staffGuard';
import { sendMail } from '../../../../lib/sendMail';
import { logCommunication } from '../../../../lib/logCommunication';
import { owedItems } from '../../../../lib/subOnboarding';
import { certificateRequests, exemptDocTypes } from '../../../../lib/insurancePolicies';
import { buildSubWelcomeEmail, buildCoiAgentEmail, agentUploadUrl } from '../../../../lib/subOnboardingEmails';

// Opens a subcontractor's portal and asks them, and their insurance agent, for
// every document (migration 218).
export async function POST(request) {
  const blocked = await blockNonStaff(request);
  if (blocked) return blocked;
  try {
    const { companyId, needsLicense, agentName, agentEmail } = await request.json();
    if (!companyId) return Response.json({ error: 'Missing company.' }, { status: 400 });
    const authorization = request.headers.get('authorization');
    const asCaller = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { global: { headers: { Authorization: authorization } } });
    const { data: { user } } = await asCaller.auth.getUser(authorization.replace(/^Bearer\s+/i, ''));
    const { data: started, error } = await asCaller.rpc('start_sub_onboarding', {
      target_company_id: companyId, needs_license: needsLicense !== false,
      agent_name_in: agentName || null, agent_email_in: agentEmail || null,
    });
    if (error) return Response.json({ error: error.message }, { status: 400 });

    const { data: company, error: companyError } = await asCaller.from('companies').select('company_name, agent_name, agent_email, insurance_policies').eq('id', companyId).single();
    if (companyError) return Response.json({ error: companyError.message }, { status: 400 });
    const items = owedItems(started.summary, exemptDocTypes(company.insurance_policies));
    const agents = certificateRequests(company, items);
    const sent = [];
    const failed = [];
    async function send(to, email, category) {
      try {
        const { provider, messageId } = await sendMail({ to, ...email, category, sentBy: user?.email || null });
        await logCommunication({ category, toEmail: to, subject: email.subject, sentBy: user?.email || null, status: 'sent', provider, messageId });
        sent.push(to);
      } catch (err) {
        await logCommunication({ category, toEmail: to, subject: email.subject, sentBy: user?.email || null, status: 'failed', errorMessage: err.message });
        failed.push(`${to}: ${err.message}`);
      }
    }
    if (items.length) await send(started.email, buildSubWelcomeEmail({ companyName: started.company_name, items, hasAgent: agents.length > 0 }), 'subcontractor_application_approved');
    for (const agent of agents) {
      await send(agent.email, buildCoiAgentEmail({ subName: company.company_name, agentName: agent.name, items: agent.items, uploadUrl: agentUploadUrl(started.token) }), 'coi_agent_request');
    }
    return Response.json({ sent, failed, items });
  } catch (err) {
    return Response.json({ error: err.message || 'Could not request the documents.' }, { status: 500 });
  }
}
