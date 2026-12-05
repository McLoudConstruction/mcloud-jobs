// Company details printed on client documents and emails. Set once under
// Settings. The office phone is for client documents; the public marketing
// site does not read it from here.
export const COMPANY_DEFAULTS = {
  legalName: 'McLoud Contracting, LLC',
  brandName: 'McLoud Construction',
  email: 'info@mcloudconstruction.com',
  website: 'mcloudconstruction.com',
  phone: '',
  address: '',
};

const clean = v => String(v ?? '').trim();

export function companyProfile(settings) {
  const s = settings || {};
  const brandName = clean(s.company_dba) || COMPANY_DEFAULTS.brandName;
  return {
    legalName: clean(s.company_legal_name) || COMPANY_DEFAULTS.legalName,
    brandName,
    phone: clean(s.company_phone) || COMPANY_DEFAULTS.phone,
    email: clean(s.company_email) || COMPANY_DEFAULTS.email,
    website: (clean(s.company_website) || COMPANY_DEFAULTS.website).replace(/^https?:\/\//i, '').replace(/\/$/, ''),
    address: clean(s.company_address) || COMPANY_DEFAULTS.address,
    warranty: clean(s.estimate_warranty_text) || warrantyText(s.warranty_default_months, brandName),
  };
}

export function warrantyText(months, name = COMPANY_DEFAULTS.brandName) {
  const m = Number(months) || 12;
  const length = m % 12 === 0 ? `${m / 12} year${m === 12 ? '' : 's'}` : `${m} months`;
  return `${name} warrants its workmanship for ${length} from substantial completion. Manufacturer warranties apply to materials and fixtures.`;
}

export function legalLine(profile) {
  return `${profile.legalName} · Doing business as ${profile.brandName}`;
}

// The right hand column of every printed page.
export function letterheadContact(profile) {
  return [profile.phone, profile.website, profile.email].filter(Boolean);
}
