// The new layout's places and the pages inside each one. Every older page has a
// home here (tests check it). Pure.
export const PLACES = [
  { key: 'today', label: 'Today', phone: true, pages: [
    { href: '/today', label: 'Needs you' },
    { href: '/dashboard', label: 'Numbers' },
    { href: '/weather-risk', label: 'Weather risk' },
  ] },
  { key: 'jobs', label: 'Projects', phone: true, pages: [
    { href: '/jobs', label: 'All projects' },
    { href: '/jobs/leads', label: 'Leads' },
    { href: '/deferred-scope', label: 'Future work' },
    { href: '/jobs/completed', label: 'Completed' },
    { href: '/jobs/lost', label: 'Lost' },
  ] },
  { key: 'calendar', label: 'Calendar', phone: true, pages: [
    { href: '/jobs/calendar', label: 'Month and week' },
    { href: '/jobs/calendar/board', label: 'Board' },
    { href: '/jobs/calendar/overview', label: 'Timeline' },
    { href: '/sales/routes', label: 'Routes' },
    { href: '/jobs/calendar/consultations', label: 'Consultations' },
  ] },
  { key: 'inbox', label: 'Inbox', phone: true, pages: [
    { href: '/messages', label: 'Conversations' },
    { href: '/notifications', label: 'Alerts' },
    { href: '/messages/website-chats', label: 'Website chats' },
    { href: '/messages/sent', label: 'Sent log' },
  ] },
  { key: 'money', label: 'Money', pages: [
    { href: '/financials', label: 'Overview' },
    { href: '/financials/receivable', label: 'Receivables' },
    { href: '/financials/payable', label: 'Bills' },
    { href: '/invoices', label: 'Invoices' },
  ] },
  { key: 'contacts', label: 'Contacts', pages: [
    { href: '/customers', label: 'People' },
    { href: '/properties', label: 'Properties' },
    { href: '/companies', label: 'Companies' },
    { href: '/customers/portal-invites', label: 'Portal invites' },
    { href: '/subcontractors', label: 'Subs' },
    { href: '/subcontractors/work-orders', label: 'Work orders' },
    { href: '/subcontractors/rfps', label: 'Bids' },
    { href: '/reviews', label: 'Reviews' },
  ] },
  { key: 'library', label: 'Library', pages: [
    { href: '/estimating/price-book', label: 'Price book' },
    { href: '/estimating/assemblies', label: 'Job kits' },
    { href: '/capture/install', label: 'Capture from store' },
  ] },
  { key: 'settings', label: 'Settings', pages: [
    { href: '/settings', label: 'Settings' },
    { href: '/settings/account', label: 'My profile' },
  ] },
];

const under = (path, href) => path === href || path.startsWith(`${href}/`);

// The page that claims a path is the one with the longest matching address, so
// /jobs/calendar belongs to Calendar and not to Jobs.
export function locate(path) {
  let best = null;
  for (const place of PLACES) {
    for (const page of place.pages) {
      if (under(path, page.href) && (!best || page.href.length > best.page.href.length)) best = { place, page };
    }
  }
  return best;
}

// Only what this person may open. A place with nothing left is hidden.
export function placesFor(canOpen) {
  return PLACES.map(place => {
    const pages = place.pages.filter(p => canOpen(p.href));
    return pages.length ? { ...place, pages, href: pages[0].href } : null;
  }).filter(Boolean);
}

export function jobIdFromPath(path) {
  return /^\/jobs\/([0-9a-f]{8}-[0-9a-f-]{20,}|j\d+)(?:\/|$)/i.exec(path || '')?.[1] || null;
}
