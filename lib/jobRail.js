// The job page organised by thing instead of phase. Each entry points at an
// existing tab and section, so every old link keeps working. Pure.
export const AREAS = [
  { key: 'home', label: 'Home', items: [
    { tab: 'Overview', section: 'summary', label: 'Home' },
    { tab: 'Build', section: 'updates', label: 'Client updates' },
    { tab: 'Build', section: 'internal', label: 'Daily log' },
  ] },
  { key: 'estimate', label: 'Estimate', items: [
    { tab: 'Sell', section: 'scope', label: 'Scope' },
    { tab: 'Sell', section: 'cost', label: 'Cost' },
    { tab: 'Sell', section: 'pricing', label: 'Pricing' },
  ] },
  { key: 'client', label: 'Client & Portal', items: [{ tab: 'Overview', section: 'customer', label: 'Client' }] },
  { key: 'schedule', label: 'Schedule', items: [{ tab: 'Schedule', label: 'Schedule' }] },
  { key: 'money', label: 'Money', items: [
    { tab: 'Overview', section: 'financials', label: 'Summary' },
    { tab: 'Plan', section: 'budget', label: 'Budget' },
    { tab: 'Build', section: 'change_orders', label: 'Change orders' },
    { tab: 'Build', section: 'job_costs', label: 'Costs' },
    { tab: 'Build', section: 'draws', label: 'Invoices' },
    { tab: 'Closeout', section: 'invoice', label: 'Final invoice' },
    { tab: 'Build', section: 'pay_apps', label: 'Pay apps', commercialOnly: true },
    { tab: 'Build', section: 'waivers', label: 'Waivers' },
  ] },
  { key: 'selections', label: 'Selections', items: [
    { tab: 'Plan', section: 'approved', label: 'Approved' },
    { tab: 'Plan', section: 'all', label: 'Sheets' },
  ] },
  { key: 'crew', label: 'Crew & Subs', items: [{ tab: 'Plan', section: 'work_orders', label: 'Work orders' }] },
  { key: 'photos', label: 'Photos & Plans', items: [
    { tab: 'Photos', label: 'Photos' },
    { tab: 'Sketch', label: 'Plans and sketch' },
  ] },
  { key: 'files', label: 'Files', items: [{ tab: 'Documents', label: 'Files' }] },
  { key: 'messages', label: 'Messages', items: [
    { tab: 'Messages', section: 'messages', label: 'Portal messages' },
    { tab: 'Messages', section: 'email', label: 'Email' },
  ] },
  { key: 'punch', label: 'Punch & Warranty', items: [
    { tab: 'Closeout', section: 'punch', label: 'Punch list' },
    { tab: 'Closeout', section: 'warranty', label: 'Warranty' },
    { tab: 'Closeout', section: 'review', label: 'Review' },
  ] },
];

// The old stage overview pages open Home in the new layout.
export const isHome = (tab, section) => (tab === 'Overview' && (!section || section === 'summary')) || section === 'overview';

export function areaFor(tab, section) {
  if (isHome(tab, section)) return AREAS[0];
  return AREAS.find(a => a.items.some(i => i.tab === tab && (!i.section || i.section === section))) || AREAS[0];
}

export function itemsFor(area, job) {
  return area.items.filter(i => !i.commercialOnly || job?.project_type === 'commercial');
}

const WON = ['approved', 'scheduled', 'active', 'completed', 'invoiced', 'paid'];
const FIELD = ['active', 'completed', 'invoiced', 'paid'];

// Why an area has nothing yet. It stays clickable.
export function notYet(areaKey, job) {
  const stage = job?.stage;
  if (areaKey === 'selections' && !WON.includes(stage)) return 'Selections start once the estimate is approved.';
  if (areaKey === 'crew' && !WON.includes(stage)) return 'Work orders start once the estimate is approved.';
  if (areaKey === 'punch' && !FIELD.includes(stage)) return 'The punch list opens once work is underway.';
  return '';
}
