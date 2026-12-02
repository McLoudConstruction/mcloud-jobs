// The ONE thing that needs the customer, ranked (spec 4.3):
// contract > change order > payment > selection > confirm a fix > question >
// blackout days > review. Returns null when nothing needs them.
import { relativeDay } from './portalRelative.js';
import { signedMoney } from './billing.js';
import { decideByLabel } from './portalSelections.js';

export function pickNeed({ job, today, signHref, changeOrders = [], invoices = [], selections = [], fixes = [], questions = [], base }) {
  const root = base || '';
  if (!job.contract_signed && ['approved', 'scheduled', 'proposal_delivered'].includes(job.stage)) {
    return { key: 'contract', eyebrow: 'Needs you', title: 'Review and sign your contract', body: 'Signing approves your estimate and reserves your project.', action: 'Review contract', href: signHref };
  }
  // A required change order outranks an optional one.
  const cos = changeOrders.filter(c => c.sent_at && !c.declined_at && !c.approved_at && !c.co_signatures?.owner?.signature);
  const co = cos.find(c => c.is_mandatory) || cos[0];
  if (co) {
    return {
      key: 'change_order', mandatory: !!co.is_mandatory, eyebrow: co.is_mandatory ? 'Required to continue' : 'Needs you',
      title: co.is_mandatory ? 'Approve a required change' : 'Review a change to your project',
      body: `${co.description ? co.description.slice(0, 120) : 'A change to the work'} (${signedMoney(Number(co.amount) || 0)})`,
      action: 'Review change', href: `/jobs/${job.job_id}/change-orders/${co.id}`,
    };
  }
  const due = invoices.filter(i => i.status === 'sent');
  if (due.length) {
    const next = [...due].sort((a, b) => String(a.due_date || 'z').localeCompare(String(b.due_date || 'z')))[0];
    return { key: 'payment', eyebrow: 'Needs you', title: 'A payment is due', body: next.due_date ? `Due ${relativeDay(next.due_date, today).toLowerCase()}.` : 'See what is due and how to pay.', action: 'See payment', href: `${root}/money` };
  }
  const sel = [...selections].filter(s => !s.ordered_at && !s.chosen).sort((a, b) => String(a.decide_by || 'z').localeCompare(String(b.decide_by || 'z')))[0];
  if (sel) {
    return { key: 'selection', eyebrow: 'Needs you', title: `Pick your ${String(sel.name || 'selection').toLowerCase()}`, body: `${decideByLabel(sel.decide_by, today)}.`, action: 'Choose', href: `${root}/selections` };
  }
  const fix = fixes[0];
  if (fix) {
    return { key: 'confirm', eyebrow: 'Needs you', title: `Is the ${String(fix.title || 'repair').toLowerCase()} fixed?`, body: 'We marked it done. Tell us if it looks right.', action: 'Take a look', href: `${root}/warranty` };
  }
  const q = questions.find(m => m.sender === 'admin' && !m.customer_read_at);
  if (q) return { key: 'question', eyebrow: 'From the office', title: 'We sent you a message', body: String(q.message || '').slice(0, 120), action: 'Read it', href: `${root}/messages` };
  return null;
}
