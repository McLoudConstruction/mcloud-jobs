// The one next step for a job, worked out from what is on file. Pure: dates are
// 'YYYY-MM-DD'. urgency orders the "Needs you" list; needsYou false means we are
// waiting on someone else.
import { PUNCH_OPEN_STATUSES } from './punch.js';
import { hasClientContract, needsOwnerNotice } from './outsideContract.js';

const DAY = 86400000;
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const day = v => (v ? String(v).slice(0, 10) : '');
const nice = v => new Date(`${day(v)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const plural = (n, word, many) => `${n} ${n === 1 ? word : many || `${word}s`}`;

const step = (key, urgency, status, sentence, why, label, dest, extra = {}) => ({
  key, urgency, status, sentence, why, action: label ? { label, dest } : null, needsYou: true, tone: 'tan', ...extra,
});
const waiting = (key, status, sentence, why, label, dest) => step(key, 0, status, sentence, why, label, dest, { needsYou: false, tone: 'blue' });

// Every step that applies, most urgent first.
export function nextSteps(job, facts = {}, today) {
  if (!job || job.stage === 'lost') return [];
  const name = facts.name || job.customer_name || 'The client';
  const steps = [];

  if (facts.hold) {
    if (facts.hold.follow_up_on > today) return [waiting('hold', 'On hold', `On hold: ${facts.hold.reason}`, `Follow up ${nice(facts.hold.follow_up_on)}`, 'Open', 'overview')];
    steps.push(step('hold', 95, 'Follow up', `Follow up on a job on hold: ${facts.hold.reason}`, 'The follow up date has arrived', 'Open', 'overview', { tone: 'amber' }));
  }
  if (facts.questions > 0) steps.push(step('question', 100, 'Question', `${name} asked ${plural(facts.questions, 'question')}.`, 'Unanswered', 'Answer', 'messages', { tone: 'amber' }));

  const won = !['new', 'inspected', 'proposal_delivered'].includes(job.stage);
  const signed = !!job.contract_finalized_at;
  const sentOn = day(job.proposal_sent_at);
  const approved = !!facts.approved || !!job.estimate_groups_submitted_at;

  const theirs = hasClientContract(job);
  const recordTheirs = () => step('client-contract', 88, 'Their contract', `Record ${name}'s contract once it is signed.`, 'On the client\'s contract', 'Record contract', 'contract', { tone: 'green' });
  if (needsOwnerNotice(job) && !['new', 'inspected', 'lost'].includes(job.stage) && (signed || won || approved)) {
    steps.push(step('notice', 82, 'Lien notice', 'Give the Notice to Owner before taking payment.', 'Their contract is in use', 'Open notice', 'contract', { tone: 'amber' }));
  }

  if (!won && !signed) {
    if (approved) {
      steps.push(theirs ? recordTheirs() : job.contract_sent_at
        ? waiting('signature', 'Waiting on signature', `${name} has the contract.`, 'Approved, not signed yet', 'View contract', 'contract')
        : step('contract', 90, 'Send contract', `${name} approved the estimate. Send the contract.`, 'Approved, no contract sent', 'Send contract', 'contract', { tone: 'green' }));
    } else if (sentOn) {
      const age = daysBetween(sentOn, today);
      if (facts.validThrough && today > facts.validThrough) {
        steps.push(step('expired', 70, 'Estimate expired', `The estimate for ${name} expired.`, `Valid through ${nice(facts.validThrough)}`, 'Review estimate', 'scope', { tone: 'red' }));
      } else if (!facts.autoFollowUps && age >= 3 && !facts.touchedRecently) {
        steps.push(step('checkin', 50, 'Check in', `Estimate sent ${plural(age, 'day')} ago with no answer.`, facts.opens ? `Opened ${plural(facts.opens, 'time')}` : 'Not opened yet', 'Check in', 'messages'));
      } else {
        steps.push(waiting('waiting', 'Estimate sent', facts.opens ? `${name} opened the estimate ${plural(facts.opens, 'time')}.` : `Waiting on ${name}.`, `Sent ${plural(Math.max(age, 0), 'day')} ago`, 'View estimate', 'scope'));
      }
    } else if (Number(facts.price) > 0) {
      steps.push(step('send', 60, 'Send estimate', 'The estimate is priced and has not been sent.', 'Price saved, nothing sent', 'Review and send', 'proposals'));
    } else if (job.stage === 'new' && !job.scheduled_start_date && !facts.walkOn && !(job.scope_items || []).length) {
      steps.push(step('book', 55, 'Book walkthrough', `Book the walkthrough for ${name}.`, 'New lead, nothing booked', 'Book walkthrough', 'schedule'));
    } else if (job.stage === 'new' && facts.walkOn && facts.walkOn >= today) {
      steps.push(step('walk', facts.walkOn === today ? 85 : 10, 'Walkthrough', facts.walkOn === today ? `Walkthrough with ${name} today.` : `Walkthrough booked for ${nice(facts.walkOn)}.`, 'On the calendar', 'Start walkthrough', 'walkthrough', { needsYou: facts.walkOn === today }));
    } else {
      steps.push(step('estimate', 45, 'Finish estimate', `Finish the estimate for ${name}.`, 'No price yet', 'Open estimate', 'scope'));
    }
  }

  if (!signed && job.stage === 'approved') {
    steps.push(theirs ? recordTheirs() : job.contract_sent_at
      ? waiting('signature', 'Waiting on signature', `${name} has the contract.`, 'Not signed yet', 'View contract', 'contract')
      : step('contract', 90, 'Send contract', `Send ${name} the contract.`, 'Approved, no contract sent', 'Send contract', 'contract', { tone: 'green' }));
  }
  if (['approved', 'scheduled'].includes(job.stage) && facts.depositUnsent) {
    steps.push(step('deposit', 85, 'Collect deposit', 'The deposit invoice has not been sent.', 'First invoice is not sent', 'Send invoice', 'draws', { tone: 'amber' }));
  }
  if (job.stage === 'approved' && !job.scheduled_start_date) {
    steps.push(step('schedule', 55, 'Schedule start', `Schedule the start for ${name}.`, 'No start date', 'Schedule', 'schedule'));
  }
  if (facts.picksOverdue > 0) steps.push(step('picks', 75, 'Picks overdue', `${plural(facts.picksOverdue, 'selection')} still waiting after a week.`, 'Sent, nothing chosen', 'Open selections', 'selections', { tone: 'red' }));
  if (facts.changeOrdersUnsent > 0) steps.push(step('co-send', 65, 'Change order', `${plural(facts.changeOrdersUnsent, 'change order')} not sent yet.`, 'Written, not sent', 'Open change orders', 'changeOrders'));
  if (facts.invoicesOverdue > 0) steps.push(step('overdue', 80, 'Invoice overdue', `${plural(facts.invoicesOverdue, 'invoice')} unpaid after 30 days.`, 'Sent, not paid', 'Open invoices', 'draws', { tone: 'red' }));
  if (job.ready_to_invoice && job.invoice_status !== 'paid') steps.push(step('ready', 78, 'Ready to invoice', 'Flagged ready to invoice.', 'Flagged on the job', 'Open invoices', 'draws'));

  const punchOpen = facts.punchOpen || 0;
  if (job.stage === 'completed' || job.stage === 'invoiced') {
    if (punchOpen > 0) steps.push(step('punch', 60, 'Punch list', `${plural(punchOpen, 'punch item')} still open.`, 'Work is complete', 'Open punch list', 'punchList'));
    else if (facts.completion === 'unsent') steps.push(step('final', 70, 'Final invoice', 'Send the completion invoice.', 'Punch list is clear', 'Open invoices', 'draws'));
    else if (facts.completion === 'sent') steps.push(waiting('final-paid', 'Waiting on payment', 'Completion invoice sent.', 'Not paid yet', 'View invoice', 'draws'));
    else if (facts.completion === 'paid') { /* nothing left to bill */ }
    else if ((job.invoice_status || 'not_sent') === 'not_sent') steps.push(step('final', 70, 'Final invoice', 'Send the final invoice.', 'Punch list is clear', 'Open final invoice', 'finalInvoice'));
    else if (job.invoice_status !== 'paid') steps.push(waiting('final-paid', 'Waiting on payment', 'Final invoice sent.', 'Not paid yet', 'View invoice', 'finalInvoice'));
  }
  const finished = day(job.completed_at);
  if ((job.stage === 'paid' || job.invoice_status === 'paid' || facts.completion === 'paid') && punchOpen === 0 && !facts.reviewStarted && !job.review_suppressed && !job.review_requested_at && finished && daysBetween(finished, today) <= 60) {
    steps.push(step('review', 20, 'Ask for a review', `Ask ${name} for a review.`, 'Finished and paid', 'Open review', 'reviews'));
  }
  if (!steps.length && job.stage === 'scheduled') steps.push(waiting('start', 'Scheduled', job.scheduled_start_date ? `Starts ${nice(job.scheduled_start_date)}.` : 'Scheduled.', 'Nothing due', 'Open schedule', 'schedule'));
  if (!steps.length && job.stage === 'active') steps.push(waiting('build', 'In progress', 'Work is underway.', 'Nothing due', 'Log the day', 'internalUpdates'));
  return steps.sort((a, b) => b.urgency - a.urgency);
}

// The step to show: the most urgent one that has not been put off.
export function nextUp(job, facts, today, snoozes = []) {
  const off = new Set(snoozes.filter(s => s.job_id === job?.id && s.until > today).map(s => s.rule_key));
  return nextSteps(job, facts, today).find(s => !off.has(s.key)) || null;
}

export function needsYou(rows) {
  return rows.filter(r => r.step?.needsYou).sort((a, b) =>
    b.step.urgency - a.step.urgency || (b.value || 0) - (a.value || 0) || String(a.job.created_at).localeCompare(String(b.job.created_at)));
}

export const openPunch = items => items.filter(p => (p.kind || 'punch') === 'punch' && PUNCH_OPEN_STATUSES.includes(p.status)).length;
