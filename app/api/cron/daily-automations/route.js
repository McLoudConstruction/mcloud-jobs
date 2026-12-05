import { createClient } from '@supabase/supabase-js';
import { buildFollowupEmail, buildScheduleReminderEmail, buildProposalFollowupEmail, buildReviewInviteEmail, buildEstimateExpiringEmail, buildMandatoryChangeOrderEmail, buildSelectionReminderEmail } from '../../../../lib/emailTemplates';
import { validUntil, daysLeft, longDate, isSigned } from '../../../../lib/estimateModel';
import { SITE_URL } from '../../../../lib/brand/email';
import { sendMail as dispatchMail } from '../../../../lib/sendMail';
import { logCommunication } from '../../../../lib/logCommunication';
import { phaseForStage } from '../../../../lib/constants';
import { tagSubjectWithJob } from '../../../../lib/emailThreading';
import { syncConnectionEmail } from '../../../../lib/integrations/emailSync';
import { workdayOnOrAfter } from '../../../../lib/scheduleDates';
import { reviewUrl } from '../../../../lib/reviews';
import { isAllowedCron } from '../../../../lib/cronAuth';
import { sendDueInvites } from '../../../../lib/portalInviteQueue';
import { reminderEstimateLink } from '../../../../lib/estimateLink';
import { jobGreeting } from '../../../../lib/names';
import { heldJobIds, remindHolds } from '../../../../lib/holdRun';
import { usesSchedule, planFollowup } from '../../../../lib/followupRun';
import { respondedJobs } from '../../../../lib/followupResponses';
import { flagExpiredEstimates } from '../../../../lib/expiredEstimates';
import { isSentOutside } from '../../../../lib/outsideContract';
import { selectionReminderDue } from '../../../../lib/selectionReminders';
import { isReminderDue, shouldAlertStaff } from '../../../../lib/changeOrderReminders';
import { signedMoney } from '../../../../lib/billing';
import { runSubOnboarding } from '../../../../lib/subOnboardingRun';
import { sendSecurityAlerts } from '../../../../lib/securityAlerts';

export const maxDuration = 60;

// Uses the service role key, not the public anon key — this route runs on
// a schedule with no logged-in user, so RLS (which requires a session)
// would otherwise block every query. Never expose this key client-side.
function getAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

// Kept as a local wrapper (same name every call site below already
// uses) but now dispatches through dispatchMail() — Resend when
// configured, SMTP as a fallback — instead of a hand-rolled SMTP-only
// nodemailer transporter, so there's no longer a transporter to pass
// in. Subject is tagged with the project number here (jobNumber is already
// on hand from each query below, avoiding an extra DB round-trip)
// rather than passing jobId through to dispatchMail(), which would tag
// it a second time.
async function sendMail({ to, subject, html, text, category, jobId, jobNumber }) {
  const taggedSubject = jobNumber ? tagSubjectWithJob(subject, jobNumber) : subject;
  try {
    const { provider, messageId } = await dispatchMail({ to, subject: taggedSubject, html, text, category, jobId: jobId || null });
    await logCommunication({ category, toEmail: to, subject: taggedSubject, jobId: jobId || null, sentBy: 'system (daily automation)', status: 'sent', provider, messageId });
  } catch (err) {
    await logCommunication({ category, toEmail: to, subject: taggedSubject, jobId: jobId || null, sentBy: 'system (daily automation)', status: 'failed', errorMessage: err.message, provider: 'unknown' });
    throw err;
  }
}

function daysBetween(dateStr, today) {
  const d = new Date(dateStr.length === 10 ? dateStr + 'T00:00:00' : dateStr);
  const diffMs = new Date(today.toDateString()) - new Date(d.toDateString());
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

// Calendar-day add on a full timestamptz or YYYY-MM-DD string, returned
// as YYYY-MM-DD — used below to turn an RFP's created_at into "2 weeks
// from RFP entry date" for the open-ended case.
function addCalendarDays(dateStr, days) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function GET(request) {
  if (!isAllowedCron(request.headers, process.env.CRON_SECRET)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return Response.json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not configured.' }, { status: 500 });
  }

  const supabase = getAdminClient();
  const today = new Date();
  const results = { followups_sent: 0, reminders_sent: 0, proposal_followups_sent: 0, expiring_reminders_sent: 0, change_order_reminders_sent: 0, selection_reminders_sent: 0, skipped_opted_out: 0, errors: [] };

  // Portal invites waiting for this morning go first. Needs migration 208.
  try {
    results.portal_invites = await sendDueInvites(supabase, today);
  } catch (err) {
    results.errors.push(`Portal invites failed: ${err.message}`);
  }

  async function isOptedOut(email) {
    if (!email) return false;
    // An inactive contact (migration 170) gets no automated email either. Before that migration is run
    // there is no is_active column, so ask again for the opt out alone.
    let { data, error } = await supabase.from('contacts').select('automated_emails_opt_out, is_active').eq('contact_email', email).maybeSingle();
    if (error) ({ data } = await supabase.from('contacts').select('automated_emails_opt_out').eq('contact_email', email).maybeSingle());
    return data?.automated_emails_opt_out === true || data?.is_active === false;
  }

  // ── Opportunity follow-ups: 2 days and 4 days after date_taken ──
  try {
    const { data: opps } = await supabase
      .from('opportunities')
      .select('*')
      .in('stage', ['prospecting', 'contacted'])
      .not('contact_email', 'is', null);

    for (const opp of opps || []) {
      if (!opp.date_taken) continue;
      const days = daysBetween(opp.date_taken, today);

      const due = [];
      if (days === 2 && !opp.followup_2d_sent_at) due.push('followup_2d_sent_at');
      if (days === 4 && !opp.followup_4d_sent_at) due.push('followup_4d_sent_at');
      if (due.length === 0) continue;

      if (await isOptedOut(opp.contact_email)) {
        results.skipped_opted_out++;
        continue;
      }

      try {
        const { subject, html, text } = buildFollowupEmail({ contactName: opp.contact_name, project: opp.project });
        await sendMail({ to: opp.contact_email, subject, html, text, category: 'opportunity_followup' });
        const patch = {};
        due.forEach(field => { patch[field] = new Date().toISOString(); });
        await supabase.from('opportunities').update(patch).eq('id', opp.id);
        results.followups_sent++;
      } catch (err) {
        results.errors.push(`Opportunity ${opp.id}: ${err.message}`);
      }
    }
  } catch (err) {
    results.errors.push(`Follow-up query failed: ${err.message}`);
  }

  // ── Schedule reminders: configurable per job via schedule_reminder_days ──
  try {
    const { data: jobs } = await supabase
      .from('jobs')
      .select('*')
      .not('scheduled_start_date', 'is', null)
      .not('customer_email', 'is', null);

    for (const job of jobs || []) {
      const daysOut = -daysBetween(job.scheduled_start_date, today); // positive = in the future
      const reminderDays = job.schedule_reminder_days || [7, 1];
      const alreadySent = job.schedule_reminders_sent || [];

      if (!reminderDays.includes(daysOut) || alreadySent.includes(daysOut)) continue;

      if (await isOptedOut(job.customer_email)) {
        results.skipped_opted_out++;
        continue;
      }

      try {
        const { subject, html, text } = buildScheduleReminderEmail({
          customerName: jobGreeting(job),
          projectAddress: job.project_address,
          scheduledStartDate: job.scheduled_start_date,
          daysOut,
        });
        await sendMail({ to: job.customer_email, subject, html, text, category: 'schedule_reminder', jobId: job.id, jobNumber: job.project_number });
        await supabase.from('jobs').update({ schedule_reminders_sent: [...alreadySent, daysOut] }).eq('id', job.id);
        results.reminders_sent++;
      } catch (err) {
        results.errors.push(`Job ${job.id}: ${err.message}`);
      }
    }
  } catch (err) {
    results.errors.push(`Reminder query failed: ${err.message}`);
  }

  // ── Proposal follow-ups: fires while a job's proposal has been sent
  // but the job hasn't been won (converted) or lost yet, up to a
  // configurable count at a configurable interval (Settings page). This
  // is separate from the opportunity 2d/4d follow-up above — that one
  // covers early-stage leads before a proposal ever goes out.
  try {
    const { data: appSettings, error: settingsError } = await supabase.from('app_settings').select('*').eq('id', 1).single();
    // Without the settings we cannot tell which schedule applies, so send nothing.
    if (settingsError) throw new Error(settingsError.message);
    const followupCount = appSettings?.proposal_followup_count ?? 3;
    const intervalDays = appSettings?.proposal_followup_interval_days ?? 4;

    const { data: jobs } = await supabase
      .from('jobs')
      .select('*')
      .not('proposal_sent_at', 'is', null)
      .lt('proposal_followups_sent_count', followupCount);

    // A customer who approved their estimate is not nudged again. Empty until
    // migration 187 has been run.
    const { data: approvals } = await supabase.from('estimate_approvals').select('job_id').eq('status', 'active');
    const approved = new Set((approvals || []).map(a => a.job_id));

    const held = await heldJobIds(supabase, appSettings);
    for (const job of jobs || []) {
      if (held.has(job.id)) continue;
      if (isSentOutside(job)) continue; // sent by hand, so no automatic reminders
      if (usesSchedule(job, appSettings)) continue; // handled by the scheduled follow ups below
      if (approved.has(job.id)) continue;
      if (phaseForStage(job.stage) !== 'opportunity' || job.stage === 'lost') continue; // won (converted past opportunity) or lost — no more follow-ups either way

      const lastAt = job.proposal_followup_last_sent_at || job.proposal_sent_at;
      const daysSinceLast = daysBetween(lastAt, today);
      if (daysSinceLast < intervalDays) continue;

      const recipient = job.billing_email || job.customer_email;
      if (!recipient) continue;

      if (await isOptedOut(recipient)) {
        results.skipped_opted_out++;
        continue;
      }

      try {
        const nextCount = (job.proposal_followups_sent_count || 0) + 1;
        const estimateUrl = await reminderEstimateLink(supabase, { job, settings: appSettings, siteUrl: SITE_URL });
        const { subject, html, text } = buildProposalFollowupEmail({ customerName: jobGreeting(job), jobType: job.job_type, followupNumber: nextCount, estimateUrl });
        await sendMail({ to: recipient, subject, html, text, category: 'proposal_followup', jobId: job.id, jobNumber: job.project_number });
        await supabase.from('jobs').update({
          proposal_followups_sent_count: nextCount,
          proposal_followup_last_sent_at: new Date().toISOString(),
        }).eq('id', job.id);
        results.proposal_followups_sent++;
      } catch (err) {
        results.errors.push(`Job ${job.id}: ${err.message}`);
      }
    }
  } catch (err) {
    results.errors.push(`Proposal follow-up query failed: ${err.message}`);
  }

  // ── Scheduled follow ups (days 1, 3, 7, 14, 25), when switched on. Stops on
  // any response or signature, can be paused per estimate, and never sends more
  // than one at a time. Needs migration 196.
  results.scheduled_followups_sent = 0;
  try {
    const { data: appSettings, error: settingsError } = await supabase.from('app_settings').select('*').eq('id', 1).single();
    if (settingsError) throw new Error(settingsError.message);
    if (appSettings?.feature_followup_schedule) {
      const { data: sentJobs, error } = await supabase.from('jobs').select('*').not('proposal_sent_at', 'is', null).is('contract_finalized_at', null);
      if (error) throw new Error(error.message);
      const jobs = (sentJobs || []).filter(job => usesSchedule(job, appSettings) && phaseForStage(job.stage) === 'opportunity' && job.stage !== 'lost');
      const { data: states, error: stateError } = jobs.length
        ? await supabase.from('estimate_followups').select('*').in('job_id', jobs.map(j => j.id))
        : { data: [] };
      if (stateError) throw new Error(stateError.message);
      const byJob = new Map((states || []).map(s => [s.job_id, s]));
      const held = await heldJobIds(supabase, appSettings);
      const due = jobs.filter(job => !held.has(job.id) && planFollowup({ job, settings: appSettings, state: byJob.get(job.id), now: today }).send);
      const responded = await respondedJobs(supabase, due);

      for (const job of due) {
        const state = byJob.get(job.id);
        const plan = planFollowup({ job, settings: appSettings, state, responded: responded.has(job.id), now: today });
        if (!plan.send) continue;
        const recipient = job.billing_email || job.customer_email;
        if (!recipient) continue;
        if (await isOptedOut(recipient)) { results.skipped_opted_out++; continue; }

        // Recorded first, so an overlapping run does not send it again. The pause
        // setting is left out on purpose, so a pause made just now is kept.
        const { error: claimError } = await supabase.from('estimate_followups')
          .upsert({ job_id: job.id, sent_on: plan.sentOn, days: plan.days, updated_at: new Date().toISOString() }, { onConflict: 'job_id' });
        if (claimError) { results.errors.push(`Job ${job.id}: ${claimError.message}`); continue; }
        try {
          const estimateUrl = await reminderEstimateLink(supabase, { job, settings: appSettings, siteUrl: SITE_URL });
          const { subject, html, text } = buildProposalFollowupEmail({ estimateUrl, customerName: jobGreeting(job), jobType: job.job_type, followupNumber: plan.days.length, validUntilLabel: longDate(plan.validThrough) });
          await sendMail({ to: recipient, subject, html, text, category: 'proposal_followup', jobId: job.id, jobNumber: job.project_number });
          results.scheduled_followups_sent++;
          // This message already gives the valid until date, so the separate
          // "expiring soon" email is not sent on top of it.
          if (daysLeft(plan.validThrough, today) <= 5) {
            await supabase.from('jobs').update({ estimate_expiry_reminded_for: plan.validThrough }).eq('id', job.id);
          }
        } catch (err) {
          await supabase.from('estimate_followups').update({ days: state?.sent_on === plan.sentOn ? state.days : [] }).eq('job_id', job.id);
          results.errors.push(`Job ${job.id}: ${err.message}`);
        }
      }
    }
  } catch (err) {
    results.errors.push(`Scheduled follow ups failed: ${err.message}`);
  }

  // ── Hold follow up dates: one notification when the date arrives. Needs 197.
  try {
    results.hold_reminders = await remindHolds(supabase, today);
  } catch (err) {
    results.errors.push(`Hold reminders failed: ${err.message}`);
  }

  // ── Estimate expiring soon: one email in the last five days an estimate is
  // valid, for each valid-until date. Needs migration 188.
  try {
    const [{ data: jobs, error }, { data: appSettings }, { data: approvals }] = await Promise.all([
      supabase.from('jobs').select('*').not('proposal_sent_at', 'is', null).is('contract_finalized_at', null),
      supabase.from('app_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('estimate_approvals').select('job_id').eq('status', 'active'),
    ]);
    if (error) throw new Error(error.message);
    const approved = new Set((approvals || []).map(a => a.job_id));
    if (appSettings?.feature_followup_schedule) {
      const { data: paused, error: pausedError } = await supabase.from('estimate_followups').select('job_id').eq('paused', true);
      if (pausedError) throw new Error(pausedError.message);
      for (const row of paused || []) approved.add(row.job_id);
    }
    for (const id of await heldJobIds(supabase, appSettings)) approved.add(id);

    for (const job of jobs || []) {
      if (!('estimate_expiry_reminded_for' in job)) break;
      if (approved.has(job.id) || isSigned(job) || isSentOutside(job)) continue;
      if (phaseForStage(job.stage) !== 'opportunity' || job.stage === 'lost') continue;
      const until = validUntil(job, appSettings || {}, null, today);
      const left = daysLeft(until, today);
      if (left === null || left < 0 || left > 5 || job.estimate_expiry_reminded_for === until) continue;
      const recipient = job.billing_email || job.customer_email;
      if (!recipient) continue;
      if (await isOptedOut(recipient)) { results.skipped_opted_out++; continue; }

      // Marked first so two overlapping runs cannot both send it.
      const { error: claimError } = await supabase.from('jobs').update({ estimate_expiry_reminded_for: until }).eq('id', job.id);
      if (claimError) { results.errors.push(`Job ${job.id}: ${claimError.message}`); continue; }
      try {
        const link = await reminderEstimateLink(supabase, { job, settings: appSettings, siteUrl: SITE_URL });
        const { subject, html, text } = buildEstimateExpiringEmail({
          customerName: jobGreeting(job), jobType: job.job_type,
          validUntilLabel: longDate(until), estimateUrl: link || undefined,
        });
        await sendMail({ to: recipient, subject, html, text, category: 'estimate_expiring', jobId: job.id, jobNumber: job.project_number });
        results.expiring_reminders_sent++;
      } catch (err) {
        await supabase.from('jobs').update({ estimate_expiry_reminded_for: job.estimate_expiry_reminded_for }).eq('id', job.id);
        results.errors.push(`Job ${job.id}: ${err.message}`);
      }
    }
  } catch (err) {
    results.errors.push(`Expiring estimate reminders failed: ${err.message}`);
  }

  // ── Expired estimates: one staff notice when a sent estimate passes its
  // valid date. Needs migration 199.
  try {
    const [{ data: appSettings, error: settingsError }, { data: approvals, error: approvalsError }] = await Promise.all([
      supabase.from('app_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('estimate_approvals').select('job_id').eq('status', 'active'),
    ]);
    if (settingsError || approvalsError) throw new Error((settingsError || approvalsError).message);
    if (appSettings?.feature_sign_once) {
      const skip = new Set([...(approvals || []).map(a => a.job_id), ...await heldJobIds(supabase, appSettings)]);
      results.expired_estimates_flagged = await flagExpiredEstimates(supabase, { settings: appSettings, skip });
    }
  } catch (err) {
    results.errors.push(`Expired estimate notices failed: ${err.message}`);
  }

  // ── RFP proposal reminders: one nudge per recipient, on the next
  // workday on/after the RFP's due date. Due date is the staff-set
  // Expected By date, or 2 weeks (14 calendar days) after the RFP was
  // created when left open-ended (migration 128). Only recipients who
  // haven't responded yet get one, and only once ever per recipient.
  // Sent as a portal_notifications row rather than a direct email —
  // its own AFTER INSERT trigger both emails the recipient (via
  // buildRfpReminderEmail, wired up in the notification-created
  // webhook) and lights up their Sub Portal bell, same fan-out already
  // used for "you were awarded this RFP".
  try {
    const { data: rfps } = await supabase
      .from('rfps')
      .select('id, job_id, title, expected_by, created_at, rfp_recipients(*)')
      .eq('status', 'open');

    const todayStr = today.toISOString().slice(0, 10);
    results.rfp_reminders_sent = 0;

    for (const rfp of rfps || []) {
      const dueDate = rfp.expected_by || addCalendarDays(rfp.created_at, 14);
      const reminderDate = workdayOnOrAfter(dueDate);
      if (todayStr < reminderDate) continue;

      for (const recipient of rfp.rfp_recipients || []) {
        if (recipient.reminder_sent_at) continue;
        if (!['sent', 'viewed'].includes(recipient.status)) continue; // already responded, awarded, or not_awarded
        if (recipient.passed_at) continue; // said they are not bidding

        try {
          const { error: notifyError } = await supabase.from('portal_notifications').insert({
            recipient_kind: 'subcontractor',
            company_id: recipient.company_id,
            job_id: rfp.job_id,
            category: 'rfp_reminder',
            message: `Just a quick reminder to submit your proposal for "${rfp.title}".`,
            link_path: '/sub-portal/rfps',
            source_id: rfp.id,
          });
          if (notifyError) throw notifyError;
          await supabase.from('rfp_recipients').update({ reminder_sent_at: new Date().toISOString() }).eq('id', recipient.id);
          results.rfp_reminders_sent++;
        } catch (err) {
          results.errors.push(`RFP recipient ${recipient.id}: ${err.message}`);
        }
      }
    }
  } catch (err) {
    results.errors.push(`RFP reminder query failed: ${err.message}`);
  }

  // ── Sub compliance reminders (migration 133): notifies each sub at the
  // expiring-soon window, at 7 days, and on expiry — once per stage per
  // document — and tells the office. The database function does the
  // de-duplication, so running this twice in a day is harmless.
  try {
    const { data: remindersSent, error: complianceError } = await supabase.rpc('run_compliance_reminders');
    if (complianceError) throw complianceError;
    results.compliance_reminders_sent = remindersSent || 0;
  } catch (err) {
    results.errors.push(`Compliance reminders failed: ${err.message}`);
  }

  // ── New subcontractor paperwork (migration 218): reminds the sub and their
  // insurance agent on day 3, 7 and 14, then tells the office it has stalled.
  try {
    await runSubOnboarding(supabase, sendMail, results);
  } catch (err) {
    results.errors.push(`Subcontractor onboarding follow ups failed: ${err.message}`);
  }

  // ── Customer review requests (migration 138). Creates a scheduled request
  // for each newly completed job, then emails the ones that are due and not
  // on hold (open punch items, unanswered message, opt-out…). The claim
  // functions mark rows sent up front so an overlapping run can't double-send;
  // if the email itself fails the row is put back for tomorrow.
  results.review_requests_sent = 0;
  results.review_reminders_sent = 0;
  try {
    await supabase.rpc('ensure_review_requests');
    for (const reminder of [false, true]) {
      const { data: claimed, error: claimErr } = await supabase.rpc(reminder ? 'claim_review_reminders' : 'claim_review_sends', { max_n: 25 });
      if (claimErr) throw new Error(claimErr.message);
      for (const r of claimed || []) {
        try {
          const { data: job } = await supabase.from('jobs').select('*').eq('id', r.job_id).maybeSingle();
          const to = job?.billing_email || job?.customer_email || r.customer_email;
          if (!to) throw new Error('No email on file');
          const { subject, html, text } = buildReviewInviteEmail({ customerName: jobGreeting(job, r.customer_name), reviewUrl: reviewUrl(r.token), projectLabel: r.project_label || job?.job_type, reminder });
          await sendMail({ to, subject, html, text, category: 'review_request', jobId: r.job_id, jobNumber: r.project_number });
          if (reminder) results.review_reminders_sent++; else results.review_requests_sent++;
        } catch (err) {
          await supabase.rpc('unclaim_review_send', { p_review: r.review_id, p_reminder: reminder });
          results.errors.push(`Review ${reminder ? 'reminder' : 'request'} for job ${r.job_id}: ${err.message}`);
        }
      }
    }
  } catch (err) {
    results.errors.push(`Review requests failed: ${err.message}`);
  }

  // ── Inbound email sync — folded in here rather than its own cron
  // entry. Hobby-plan Vercel caps cron at 2 jobs total, both daily-only;
  // a separate more-frequent schedule for this exceeded both limits at
  // once. Runs once a day, same as everything else in this route, and
  // /api/cron/sync-email still exists standalone for a manual/admin
  // trigger if a faster check is ever needed by hand.
  try {
    const { data: connections } = await supabase
      .from('integration_connections')
      .select('*')
      .in('provider', ['google', 'microsoft']);
    results.email_synced = 0;
    for (const connection of connections || []) {
      try {
        const { synced } = await syncConnectionEmail(connection);
        results.email_synced += synced || 0;
      } catch (err) {
        results.errors.push(`Email sync (${connection.provider}, staff ${connection.staff_id}): ${err.message}`);
      }
    }
  } catch (err) {
    results.errors.push(`Email sync query failed: ${err.message}`);
  }

  // Required change orders still waiting on approval: remind the customer
  // (faster when work is stopped) and alert staff as it drags on.
  try {
    const { data: pendingCos, error: coError } = await supabase.from('change_orders').select('*').eq('is_mandatory', true).not('sent_at', 'is', null).is('declined_at', null).is('approved_at', null);
    if (coError) throw coError;
    for (const co of pendingCos || []) {
      if (!isReminderDue(co)) continue;
      const { data: job } = await supabase.from('jobs').select('*').eq('id', co.job_id).maybeSingle();
      if (!job) continue;
      const recipient = job.billing_email || job.customer_email;
      if (!recipient) continue;
      if (await isOptedOut(recipient)) { results.skipped_opted_out++; continue; }
      try {
        const nextCount = (co.approval_reminders_sent || 0) + 1;
        const { subject, html, text } = buildMandatoryChangeOrderEmail({
          customerName: jobGreeting(job), amountLabel: signedMoney(Number(co.amount) || 0), description: co.description,
          workStopped: co.work_stopped, reminderNumber: nextCount, url: `${SITE_URL}/jobs/${co.job_id}/change-orders/${co.id}`,
        });
        await sendMail({ to: recipient, subject, html, text, category: 'change_order_reminder', jobId: job.id, jobNumber: job.project_number });
        await supabase.from('change_orders').update({ approval_reminders_sent: nextCount, approval_last_reminder_at: new Date().toISOString() }).eq('id', co.id);
        results.change_order_reminders_sent++;
        if (shouldAlertStaff(nextCount)) {
          await supabase.from('notifications').insert({
            message: `A required change order on Job #${job.project_number || ''} is still not approved after ${nextCount} reminders${co.work_stopped ? '. Work is stopped' : ''}. Consider calling the customer.`,
            job_id: job.id, owner_notify: true,
          });
        }
      } catch (err) {
        results.errors.push(`Change order ${co.id}: ${err.message}`);
      }
    }
  } catch (err) {
    results.errors.push(`Change order reminders failed: ${err.message}`);
  }

  // Selection reminders: 2 days before decide_by and the morning of (max 3).
  try {
    const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
    const { data: sels, error: selError } = await supabase.from('material_selections').select('*').not('sent_at', 'is', null).is('ordered_at', null).not('decide_by', 'is', null);
    if (selError) throw selError;
    for (const sel of sels || []) {
      if (!selectionReminderDue(sel, todayIso)) continue;
      const { data: job } = await supabase.from('jobs').select('*').eq('id', sel.job_id).maybeSingle();
      const recipient = job && (job.billing_email || job.customer_email);
      if (!recipient) continue;
      if (await isOptedOut(recipient)) { results.skipped_opted_out++; continue; }
      try {
        const { subject, html, text } = buildSelectionReminderEmail({ customerName: jobGreeting(job), title: sel.title, daysLeft: sel.decide_by === todayIso ? 0 : 2, url: `${SITE_URL}/customerportal` });
        await sendMail({ to: recipient, subject, html, text, category: 'selection_reminder', jobId: job.id, jobNumber: job.project_number });
        await supabase.from('material_selections').update({ reminders_sent: (sel.reminders_sent || 0) + 1, last_reminder_on: todayIso }).eq('id', sel.id);
        results.selection_reminders_sent++;
      } catch (err) {
        results.errors.push(`Selection ${sel.id}: ${err.message}`);
      }
    }
  } catch (err) {
    results.errors.push(`Selection reminders failed: ${err.message}`);
  }

  try {
    results.security_alerts = await sendSecurityAlerts(supabase, dispatchMail);
  } catch (err) {
    results.errors.push(`Security alerts failed: ${err.message}`);
  }

  return Response.json(results);
}
