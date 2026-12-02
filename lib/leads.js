// Leads (the opportunities table) as they show on Projects. Pure.
export const LEAD_STAGES = ['prospecting', 'contacted', 'site_request', 'lost', 'converted'];
export const LEAD_LABELS = { prospecting: 'Prospecting', contacted: 'Contacted', site_request: 'Site request', lost: 'Lost', converted: 'Converted' };
export const OPEN_LEAD_STAGES = ['prospecting', 'contacted', 'site_request'];
export const LEAD_BADGES = {
  prospecting: 'badge-new', contacted: 'badge-proposal_delivered', site_request: 'badge-inspected', lost: 'badge-lost', converted: 'badge-approved',
};
export const LEAD_FILTERS = [{ key: 'open', label: 'Open' }, ...LEAD_STAGES.map(key => ({ key, label: LEAD_LABELS[key] }))];

// For the old layout, which has no estimate facts: a job nothing has happened to
// yet is a lead. One that is dated or has an estimate out is a project.
export const isLeadStageJob = job => job.stage === 'new' && !job.scheduled_start_date && !job.proposal_sent_at;

export const leadName = l => l?.company || l?.contact_name || 'Unnamed lead';

const inFilter = (lead, filter) => (filter === 'open' ? OPEN_LEAD_STAGES.includes(lead.stage) && !lead.job_id : lead.stage === filter);

export function matchesLead(lead, search = '') {
  const q = search.trim().toLowerCase();
  return !q || [lead.company, lead.contact_name, lead.project, lead.address, lead.site_address, lead.contact_email, lead.contact_phone]
    .some(v => String(v || '').toLowerCase().includes(q));
}

// Newest first.
export function filterLeads(leads = [], filter = 'open', search = '') {
  return leads.filter(l => inFilter(l, filter) && matchesLead(l, search))
    .sort((a, b) => String(b.date_taken || b.created_at || '').localeCompare(String(a.date_taken || a.created_at || '')));
}

export const leadCounts = leads => Object.fromEntries(LEAD_FILTERS.map(f => [f.key, filterLeads(leads, f.key).length]));
