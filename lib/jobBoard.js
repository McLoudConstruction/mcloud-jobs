// Jobs with what each needs next. Leads live on their own page. buildRows is pure.
import { completionState } from './billingPlan.js';
import { nextUp, nextSteps, openPunch, daysBetween } from './nextUp.js';
import { validUntil, isoDay } from './estimateModel.js';
import { displayStage, canComplete } from './redesign/stages.js';
import { completionFacts } from './completed.js';
import { usesSchedule } from './followupRun.js';

export const VIEWS = [
  { key: 'all', label: 'All' },
  { key: 'estimating', label: 'Estimating' },
  { key: 'waiting', label: 'Waiting on client' },
  { key: 'approved', label: 'Approved' },
  { key: 'progress', label: 'In progress' },
  { key: 'closing', label: 'Closing out' },
  { key: 'completed', label: 'Completed' },
  { key: 'hold', label: 'On hold' },
  { key: 'lost', label: 'Lost' },
];

// Rows in these views are leads. They show on the Leads page, not on Projects.
export const LEAD_VIEWS = ['leads', 'walkthroughs'];
export const isLeadRow = row => LEAD_VIEWS.includes(row.view);

// A job with no estimate yet that already has a date for the work.
export const isDatedEarly = job => job.stage === 'new' && !!job.scheduled_start_date;

export function viewOf(job, facts = {}) {
  if (job.stage === 'lost') return 'lost';
  if (facts.hold) return 'hold';
  if (['completed', 'invoiced', 'paid'].includes(job.stage)) return canComplete(completionFacts(job, facts.punchItems || [], facts.completion)) ? 'completed' : 'closing';
  if (job.stage === 'active') return 'progress';
  if (job.stage === 'approved' || job.stage === 'scheduled') return 'approved';
  if (job.proposal_sent_at || job.stage === 'proposal_delivered') return 'waiting';
  if (job.stage === 'inspected' || Number(facts.price) > 0) return 'estimating';
  // Work on the calendar is a project, whatever paperwork is behind it.
  if (isDatedEarly(job)) return 'approved';
  return facts.walkOn ? 'walkthroughs' : 'leads';
}

const group = rows => {
  const out = new Map();
  for (const r of rows || []) {
    if (!out.has(r.job_id)) out.set(r.job_id, []);
    out.get(r.job_id).push(r);
  }
  return out;
};

export function factsFor(job, data, today, now = new Date()) {
  const of = key => data.by[key].get(job.id) || [];
  const age = v => (v ? daysBetween(String(v).slice(0, 10), today) : 0);
  const walk = of('events').filter(e => /walk|bid/i.test(e.event_type || '')).map(e => e.event_date).sort();
  const walkOn = walk.find(d => d >= today) || walk.at(-1) || '';
  const sentOn = job.proposal_sent_at ? isoDay(job.proposal_sent_at, job.timezone || 'America/Chicago') : '';
  const invoices = of('invoices');
  const opens = new Set(of('opens').map(e => e.session_key)).size;
  return {
    price: Number(of('financials')[0]?.contract_price) || 0,
    hold: data.settings?.feature_job_hold ? of('holds')[0] || null : null,
    questions: of('questions').filter(q => !q.response && !q.read_at).length,
    approved: of('approvals').length > 0,
    walkOn,
    opens,
    validThrough: sentOn ? validUntil(job, data.settings || {}, null, now) : '',
    autoFollowUps: usesSchedule(job, data.settings),
    depositUnsent: invoices.some(i => /deposit/i.test(i.description || '')) && invoices.every(i => (i.status || 'not_sent') === 'not_sent'),
    completion: completionState(invoices),
    invoicesOverdue: invoices.filter(i => i.status === 'sent' && age(i.sent_at || i.invoiced_at) > 30).length,
    picksOverdue: of('selections').filter(s => s.status === 'sent' && age(s.sent_at) > 7).length,
    changeOrdersUnsent: of('changeOrders').filter(c => !c.sent_at && !c.declined_at && !c.co_signatures?.owner?.signature && !c.approved_at).length,
    punchItems: of('punch'),
    punchOpen: openPunch(of('punch')),
    reviewStarted: of('reviews').length > 0,
  };
}

export function buildRows(raw, { today, now = new Date() }) {
  const data = {
    settings: raw.settings,
    by: Object.fromEntries(['financials', 'holds', 'questions', 'approvals', 'events', 'opens', 'invoices', 'selections', 'changeOrders', 'punch', 'reviews'].map(k => [k, group(raw[k])])),
  };
  return (raw.jobs || []).map(job => {
    const facts = factsFor(job, data, today, now);
    const view = viewOf(job, facts);
    const step = nextUp(job, facts, today, raw.snoozes || []);
    let stage = 'lost';
    try { stage = displayStage(job.stage, completionFacts(job, facts.punchItems, facts.completion)); } catch { /* a stage this list does not know */ }
    // Steps put off until a later day, soonest first.
    const later = (raw.snoozes || []).filter(s => s.job_id === job.id && s.until > today)
      .map(s => ({ key: s.rule_key, until: s.until, step: nextSteps(job, facts, today).find(n => n.key === s.rule_key) }))
      .filter(s => s.step).sort((a, b) => a.until.localeCompare(b.until));
    return { id: job.id, job, facts, view, step, later, stage, value: facts.price, updated: job.updated_at || job.created_at };
  });
}

// Leads from the pipeline that have not become a job yet.
export function leadRows(opportunities = []) {
  return opportunities.filter(o => !o.job_id && ['prospecting', 'contacted', 'site_request', 'proposal'].includes(o.stage));
}

export function filterRows(rows, view, search = '') {
  const q = search.trim().toLowerCase();
  return rows.filter(r => (view === 'all' ? r.view !== 'lost' && !isLeadRow(r) : view === 'leads' ? isLeadRow(r) : r.view === view)
    && (!q || [r.job.project_number, r.job.customer_name, r.job.project_address, r.job.property_name, r.job.job_type].some(v => String(v || '').toLowerCase().includes(q))));
}

// Needs action first, then the most recently changed.
export function sortRows(rows) {
  return [...rows].sort((a, b) => (b.step?.needsYou ? b.step.urgency : -1) - (a.step?.needsYou ? a.step.urgency : -1) || String(b.updated).localeCompare(String(a.updated)));
}

export function viewCounts(rows) {
  return Object.fromEntries(VIEWS.map(v => [v.key, filterRows(rows, v.key).length]));
}
