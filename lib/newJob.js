// Rules for the three step New Job flow. Pure.
import { composeBilling } from './partyAddress.js';

export const RESIDENTIAL_TYPES = ['Kitchen', 'Bath', 'Tub to shower', 'Aging in place bath', 'Basement', 'Accessibility', 'Repair', 'Other'];

export const EMPTY_JOB = {
  project_type: 'residential', project_street: '', project_unit: '', project_city: '', project_state: '', project_zip: '',
  first_name: '', last_name: '', company: '', property_name: '', property_id: '', customer_email: '', customer_phone: '',
  job_type: '', description: '', referral_name: '', walkDate: '', walkTime: '',
};

export const STEPS = ['Where', 'Who and what', 'Walkthrough'];

const text = v => String(v || '').trim();

export function stepProblem(step, form) {
  if (step === 0) {
    if (!text(form.project_street)) return 'Enter the street address.';
  }
  if (step === 1) {
    if (!text(form.first_name) || !text(form.last_name)) return 'Enter a first and last name.';
    if (form.project_type === 'commercial' && !text(form.company)) return 'Enter the company name.';
    if (!text(form.customer_email) && !text(form.customer_phone)) return 'Enter a phone number or an email.';
    if (text(form.customer_email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(form.customer_email))) return 'That email address does not look right.';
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
