'use client';
// Saves a job from the New Job flow. Nothing is emailed or texted.
import { supabase } from './supabaseClient';
import { peekNextProjectNumber } from './assignProjectNumber';
import { jobPayload, fullName } from './newJob';

export async function createJob(form, { contact: chosen = null, opportunityId = null, staffId = null } = {}) {
  const contactId = chosen?.id || null;
  const payload = jobPayload(form, { projectNumber: await peekNextProjectNumber(form.project_type), contactId, contact: chosen });
  const insert = () => supabase.from('jobs').insert(payload).select().single();
  let { data, error } = await insert();
  // Someone else may have taken the same number at the same moment.
  for (let attempt = 0; attempt < 3 && error?.code === '23505'; attempt++) {
    payload.project_number = await peekNextProjectNumber(form.project_type);
    ({ data, error } = await insert());
  }
  // Columns from later migrations: save without one that is not there yet.
  for (const column of ['contact_id', 'property_name']) {
    if (error && column in payload && new RegExp(column).test(error.message || '')) {
      if (column === 'property_name') payload.description = [`Property: ${payload.property_name}`, payload.description].filter(Boolean).join('\n');
      delete payload[column];
      ({ data, error } = await insert());
    }
  }
  if (error) throw new Error(error.message);

  const warnings = [];
  const name = fullName(form);
  if (!contactId) {
    const { data: contact, error: contactError } = await supabase.from('contacts').insert({
      name: payload.customer_name,
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      management_company: form.project_type === 'commercial' ? form.company.trim() : null,
      contact_email: payload.customer_email,
      contact_phone: payload.customer_phone,
      contact_type: form.project_type === 'commercial' ? 'Commercial' : 'Residential - Homeowner',
    }).select('id').maybeSingle();
    if (contactError) warnings.push(`The contact was not saved: ${contactError.message}`);
    else if (contact?.id) await supabase.from('jobs').update({ contact_id: contact.id }).eq('id', data.id);
  }
  if (opportunityId) {
    const { error: convertError } = await supabase.from('opportunities').update({ stage: 'converted', job_id: data.id }).eq('id', opportunityId);
    if (convertError) warnings.push(`The lead was not marked converted: ${convertError.message}`);
  }
  if (payload.customer_email) {
    // Portal access is made ready. The invite is only ever sent by hand.
    const { error: accessError } = await supabase.from('job_portal_access').insert({ job_id: data.id, email: payload.customer_email, name, portal_access: true, notify: true });
    if (accessError) warnings.push('Portal access was not set up. Check it on the job.');
  }
  if (form.walkDate) {
    const { error: visitError } = await supabase.from('schedule_events').insert({
      job_id: data.id, event_type: 'bid_walk', event_date: form.walkDate, event_time: form.walkTime || null,
      description: 'Walkthrough', assigned_staff_ids: staffId ? [staffId] : [],
    });
    if (visitError) warnings.push(`The walkthrough was not put on the calendar: ${visitError.message}`);
  }
  return { job: data, warnings };
}
