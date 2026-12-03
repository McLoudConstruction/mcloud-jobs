// Runs once a day from the cron: chases whatever a new subcontractor still owes.
import { planOnboardingFollowup, itemAsk, AGENT_TYPES } from './subOnboarding.js';
import { buildCoiAgentEmail, agentUploadUrl } from './subOnboardingEmails.js';

export async function runSubOnboarding(supabase, send, results, now = new Date()) {
  results.sub_onboarding_reminders = 0;
  const { data: rows, error } = await supabase.from('sub_onboarding')
    .select('*, companies(company_name, agent_name, agent_email)').is('completed_at', null).is('stalled_at', null);
  if (error) throw error;
  for (const row of rows || []) {
    try {
      const { data: summary, error: sumError } = await supabase.rpc('sub_compliance_summary', { target_company_id: row.company_id });
      if (sumError) throw sumError;
      const plan = planOnboardingFollowup(row, summary, now);
      if (!plan) continue;
      const company = row.companies || {};
      const wanted = plan.items.map(k => itemAsk(k).replace(/^(A|Your) /, '')).join(', ');
      if (plan.type === 'stall') {
        const { error: noteError } = await supabase.from('notifications').insert({ message: `${company.company_name} still has documents outstanding after two weeks of reminders: ${wanted}.`, source_id: row.company_id });
        if (noteError) throw noteError;
        await supabase.from('sub_onboarding').update({ stalled_at: now.toISOString() }).eq('company_id', row.company_id);
        continue;
      }
      // Marked first, so an overlapping run cannot send the same reminder twice.
      const { data: claimed, error: claimError } = await supabase.from('sub_onboarding')
        .update({ reminder_stage: plan.stage, last_reminder_at: now.toISOString() })
        .eq('company_id', row.company_id).lt('reminder_stage', plan.stage).select('company_id');
      if (claimError) throw claimError;
      if (!claimed?.length) continue;
      const { error: portalError } = await supabase.from('portal_notifications').insert({
        recipient_kind: 'subcontractor', company_id: row.company_id, category: 'compliance_missing',
        message: `We are still waiting on: ${plan.items.map(itemAsk).join(', ')}. Please finish these so we can send you work.`,
        link_path: '/sub-portal/settings',
      });
      if (portalError) throw portalError;
      if (company.agent_email && plan.items.some(k => AGENT_TYPES.includes(k))) {
        if (new Date(row.token_expires_at) > now) {
          await send({ to: company.agent_email, category: 'coi_agent_request', ...buildCoiAgentEmail({ subName: company.company_name, agentName: company.agent_name, items: plan.items, uploadUrl: agentUploadUrl(row.upload_token), reminder: true }) });
        }
      }
      results.sub_onboarding_reminders++;
    } catch (err) {
      results.errors.push(`Onboarding ${row.company_id}: ${err.message}`);
    }
  }
}
