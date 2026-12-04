'use client';
// Saves a job from the New Job flow. Nothing is emailed or texted.
import { supabase } from './supabaseClient';
import { peekNextProjectNumber } from './assignProjectNumber';
import { jobPayload, fullName, contactRow, contactFill } from './newJob';
import { linkContactToProperty } from './contactProperties';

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
    const { data: contact, error: contactError } = await supabase.from('contacts').insert(contactRow(form)).select('id').maybeSingle();
    if (contactError) warnings.push(`The contact was not saved: ${contactError.message}`);
    else if (contact?.id) {
      const { error: linkError } = await supabase.from('jobs').update({ contact_id: contact.id }).eq('id', data.id);
      if (linkError) warnings.push(`The contact was saved but not linked to the job: ${linkError.message}`);
    }
  } else {
    const fill = contactFill(chosen, form);
    if (Object.keys(fill).length) {
      const { error: fillError } = await supabase.from('contacts').update(fill).eq('id', contactId);
      if (fillError) warnings.push(`The contact was linked but not updated: ${fillError.message}`);
    }
    if (form.project_type === 'commercial' && form.property_id) {
      const linked = await linkContactToProperty(contactId, form.property_id);
      if (!linked.ok) warnings.push(`The contact was not linked to the property: ${linked.error}`);
    }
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
