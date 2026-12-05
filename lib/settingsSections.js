// The Settings menu: groups, sections and where old ?tab= links now go. Pure.
export const SETTINGS_GROUPS = [
  { label: 'You', sections: [
    { key: 'account', label: 'My account', blurb: 'Profile, home address, notifications and password' },
  ] },
  { label: 'Business', sections: [
    { key: 'company', label: 'Company', blurb: 'Office details, logo, brand color and photos' },
    { key: 'sales', label: 'Sales and website', blurb: 'Consultation booking hours and blackout dates' },
    { key: 'estimates', label: 'Estimates and contracts', blurb: 'Pricing, general conditions, terms and signing' },
    { key: 'jobs', label: 'Jobs and closeout', blurb: 'Job holds, warranty and customer reviews' },
    { key: 'subcontractors', label: 'Subcontractors', blurb: 'Compliance, agreement, lien waivers and pay applications' },
  ] },
  { label: 'System', sections: [
    { key: 'email', label: 'Email and alerts', blurb: 'Office alerts, sending, follow ups and templates' },
    { key: 'connections', label: 'Connections', blurb: 'Calendar, email, accounting, services and AI' },
    { key: 'team', label: 'Team and access', blurb: 'Staff accounts and bot keys' },
  ] },
];

export const SETTINGS_SECTIONS = SETTINGS_GROUPS.flatMap(g => g.sections);

export const settingsSection = key => SETTINGS_SECTIONS.find(s => s.key === key) || null;

// The tabs Settings used to have. Bookmarks and old emails keep working.
export const OLD_SETTINGS_TABS = {
  'Cosmetic': '/settings/company',
  'Client Documents': '/settings/company',
  'Dashboard': '/dashboard',
  'Automation': '/settings/estimates',
  'Integrations': '/settings/connections',
  'Consultations': '/settings/sales',
  'Email Templates': '/settings/email',
  'Communications Log': '/messages/sent',
  'Users': '/settings/team',
  'Bots': '/settings/team',
  'Account': '/settings/account',
};
