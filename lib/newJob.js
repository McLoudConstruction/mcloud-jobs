// Rules for the three step New Job flow. Pure.
import { composeBilling } from './partyAddress.js';

export const RESIDENTIAL_TYPES = ['Kitchen', 'Bath', 'Tub to shower', 'Aging in place bath', 'Basement', 'Accessibility', 'Repair', 'Other'];

export const EMPTY_JOB = {
  project_type: 'residential', project_street: '', project_unit: '', project_city: '', project_state: '', project_zip: '',
  first_name: '', last_name: '', company: '', property_name: '', property_id: '', customer_email: '', customer_phone: '',
  job_type: '', description: '', referral_name: '', walkDate: '', walkTime: '',
};

export const STEPS = ['Customer and address', 'Job details', 'Walkthrough'];

const text = v => String(v || '').trim();

export function stepProblem(step, form) {
  if (step === 0) {
    if (!text(form.first_name) || !text(form.last_name)) return 'Enter a first and last name.';
    if (form.project_type === 'commercial' && !text(form.company)) return 'Enter the company name.';
    if (!text(form.customer_email) && !text(form.customer_phone)) return 'Enter a phone number or an email.';
    if (text(form.customer_email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(form.customer_email))) return 'That email address does not look right.';
    if (!text(form.project_street)) return 'Enter the street address.';
  }
  if (step === 2 && form.walkTime && !form.walkDate) return 'Pick a date for the walkthrough.';
  return '';
}

export const fullName = form => `${text(form.first_name)} ${text(form.last_name)}`.trim();

// The job row to save. Blank values are left out so older databases still accept it.
export function jobPayload(form, { projectNumber, contactId, contact } = {}) {
  const commercial = form.project_type === 'commercial';
  const row = {
    project_type: form.project_type,
    project_number: projectNumber,
    stage: 'new',
    customer_name: commercial ? text(form.company) : fullName(form),
    customer_contact: fullName(form),
    customer_email: text(form.customer_email) || null,
    customer_phone: text(form.customer_phone) || null,
    description: text(form.description) || null,
    referral_name: text(form.referral_name) || null,
  };
  for (const key of ['project_street', 'project_unit', 'project_city', 'project_state', 'project_zip', 'job_type']) {
    if (text(form[key])) row[key] = text(form[key]);
  }
  if (commercial && text(form.property_name)) row.property_name = text(form.property_name);
  if (commercial && form.property_id) row.property_id = form.property_id;
  if (contactId) row.contact_id = contactId;
  Object.assign(row, billingFrom(contact, form.project_type));
  return row;
}

// The chosen contact's billing details go onto the job, as before. A business
// contact's address is not copied onto a residential job.
export function billingFrom(contact, projectType) {
  if (!contact) return {};
  if (projectType === 'residential' && contact.contact_type !== 'Residential - Homeowner') return {};
  const out = {};
  if (contact.billing_email) out.billing_email = contact.billing_email;
  for (const part of ['street', 'unit', 'city', 'state', 'zip']) {
    const value = contact[`billing_${part}`] || contact[`address_${part}`];
    if (value) out[`billing_${part}`] = value;
  }
  // Documents and invoices read the one line form.
  const line = composeBilling(out);
  if (line) out.billing_address = line;
  return out;
}

// Jobs already on file at the same street address.
export function sameAddress(jobs, form) {
  const norm = v => String(v || '').toLowerCase().replace(/[.,#]/g, '').replace(/\s+/g, ' ').trim();
  const street = norm(form.project_street);
  if (street.length < 5) return [];
  return (jobs || []).filter(j => norm(j.project_street) === street || norm(j.project_address).startsWith(`${street} `) || norm(j.project_address) === street);
}

const lower = v => text(v).toLowerCase();
const digitsOf = v => String(v || '').replace(/\D/g, '');

// Someone already on file who is plainly the person typed: the same name, and
// the same email or phone.
export function samePerson(contacts, form) {
  const name = lower(fullName(form));
  const email = lower(form.customer_email);
  const phone = digitsOf(form.customer_phone);
  return (contacts || []).find(c => lower(c.name) === name
    && ((email && lower(c.contact_email) === email) || (phone.length >= 10 && digitsOf(c.contact_phone) === phone))) || null;
}

// A homeowner's job address is their own address.
function homeAddress(form) {
  if (form.project_type !== 'residential' || !text(form.project_street)) return {};
  return {
    address_street: text(form.project_street), address_unit: text(form.project_unit) || null,
    address_city: text(form.project_city) || null, address_state: text(form.project_state) || null, address_zip: text(form.project_zip) || null,
  };
}

// The new person to save in People.
export function contactRow(form) {
  const commercial = form.project_type === 'commercial';
  return {
    name: fullName(form), first_name: text(form.first_name), last_name: text(form.last_name),
    management_company: commercial ? text(form.company) : null,
    contact_email: text(form.customer_email) || null,
    contact_phone: text(form.customer_phone) || null,
    contact_type: commercial ? 'Commercial' : 'Residential - Homeowner',
    ...homeAddress(form),
    ...(form.shared_email ? { shared_email: true } : {}),
    ...(commercial && form.property_id ? { property_id: form.property_id, property: text(form.property_name) || null } : {}),
  };
}

// What a linked person was missing and the form now has. Nothing on file is replaced.
export function contactFill(contact, form) {
  const out = {};
  if (!text(contact.contact_email) && text(form.customer_email)) out.contact_email = text(form.customer_email);
  if (!text(contact.contact_phone) && text(form.customer_phone)) out.contact_phone = text(form.customer_phone);
  const homeowner = !contact.contact_type || contact.contact_type === 'Residential - Homeowner';
  if (homeowner && !text(contact.address_street)) Object.assign(out, homeAddress(form));
  return out;
}

// The address on a homeowner's record, for an empty address on the form.
export function addressFromContact(contact, form) {
  if (form.project_type !== 'residential' || text(form.project_street) || !text(contact?.address_street)) return {};
  return {
    project_street: contact.address_street, project_unit: contact.address_unit || '', project_city: contact.address_city || '',
    project_state: contact.address_state || '', project_zip: contact.address_zip || '',
  };
}
