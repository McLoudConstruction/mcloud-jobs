import { createClient } from '@supabase/supabase-js';
import { sendMail } from '../../../../lib/sendMail';
import { logCommunication } from '../../../../lib/logCommunication';
import { buildSubApplicationReceivedEmail } from '../../../../lib/emailTemplates';
import { normalizePolicies, exemptPolicies, POLICY_NAMES } from '../../../../lib/insurancePolicies';

function serviceClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function b64ToBuffer(b64) {
  return Buffer.from(b64, 'base64');
}

function sanitizeFilename(name) {
  return String(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100);
}

export async function GET(request) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return Response.json({ error: 'Server not configured.' }, { status: 500 });
    }
    const token = new URL(request.url).searchParams.get('token');
    if (!token) return Response.json({ error: 'Missing token.' }, { status: 400 });

    const supabase = serviceClient();
    const { data, error } = await supabase
      .from('subcontractor_applications')
      .select('token, invited_email, invited_company_hint, status, company_name, contact_name, contact_phone, contact_email, street, unit, city, state, zip, services_offered, notes')
      .eq('token', token)
      .maybeSingle();

    if (error) return Response.json({ error: error.message }, { status: 500 });
    if (!data) return Response.json({ error: 'This invite link isn\'t valid.' }, { status: 404 });

    return Response.json({ application: data });
  } catch (err) {
    return Response.json({ error: err.message || 'Something went wrong.' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return Response.json({ error: 'Server not configured.' }, { status: 500 });
    }

    const body = await request.json();
    const { token } = body;
    if (!token) return Response.json({ error: 'Missing token.' }, { status: 400 });

    const supabase = serviceClient();
    const { data: existing, error: findError } = await supabase
      .from('subcontractor_applications')
      .select('id, status')
      .eq('token', token)
      .maybeSingle();

    if (findError) return Response.json({ error: findError.message }, { status: 500 });
    if (!existing) return Response.json({ error: 'This invite link isn\'t valid.' }, { status: 404 });
    // A link is good for one application. Once it has been sent in or
    // reviewed, the same link cannot rewrite it.
    if (existing.status !== 'invited') return Response.json({ error: 'This application has already been sent in.' }, { status: 409 });

    const companyName = (body.companyName || '').trim();
    const contactName = (body.contactName || '').trim();
    const contactPhone = (body.contactPhone || '').trim();
    const contactEmail = (body.contactEmail || '').trim();
    const street = (body.street || '').trim();
    const unit = (body.unit || '').trim();
    const city = (body.city || '').trim();
    const state = (body.state || '').trim();
    const zip = (body.zip || '').trim();
    const servicesOffered = Array.isArray(body.servicesOffered) ? body.servicesOffered : [];
    const insurance = normalizePolicies(body.insurancePolicies);
    if (insurance.error) return Response.json({ error: insurance.error }, { status: 400 });
    // The general liability agent is the company's main one. The earlier form
    // sends no policies, only that agent.
    const gl = insurance.policies.find(p => p.type === 'gl');
    const agentName = String(gl?.agent_name || body.agentName || '').trim().slice(0, 200);
    const agentEmail = String(gl?.agent_email || body.agentEmail || '').trim().toLowerCase().slice(0, 200);
    if (!agentName || !/^\S+@\S+\.\S+$/.test(agentEmail)) {
      return Response.json({ error: 'Add your insurance agent\'s name and email address.' }, { status: 400 });
    }

    if (!companyName || !contactName || !contactPhone || !contactEmail || !street || !city || !state || !zip) {
      return Response.json({ error: 'All fields are required except "Unit / suite" and "Anything else we should know?".' }, { status: 400 });
    }
    if (servicesOffered.length === 0) {
      return Response.json({ error: 'Please select at least one service offered.' }, { status: 400 });
    }
    // W9/COI are no longer collected at application time — they're
    // gathered separately after review (see the admin-side "Upload W9" /
    // "Upload COI" buttons in app/subcontractors/page.js). The upload
    // handling below is left in place and still works if a future
    // version of this form ever sends these fields again; it's simply a
    // no-op now since body.w9Base64/coiBase64 are never set.
    let w9StoragePath = null;
    let coiStoragePath = null;
    let photoStoragePaths = [];

    if (body.w9Base64 && body.w9Filename) {
      const path = `applications/${existing.id}/w9-${Date.now()}-${sanitizeFilename(body.w9Filename)}`;
      const { error: upErr } = await supabase.storage.from('subcontractor-docs').upload(path, b64ToBuffer(body.w9Base64), {
        contentType: body.w9ContentType || 'application/octet-stream',
      });
      if (!upErr) w9StoragePath = path;
    }
    if (body.coiBase64 && body.coiFilename) {
      const path = `applications/${existing.id}/coi-${Date.now()}-${sanitizeFilename(body.coiFilename)}`;
      const { error: upErr } = await supabase.storage.from('subcontractor-docs').upload(path, b64ToBuffer(body.coiBase64), {
        contentType: body.coiContentType || 'application/octet-stream',
      });
      if (!upErr) coiStoragePath = path;
    }
    if (Array.isArray(body.workPhotos)) {
      for (const [i, photo] of body.workPhotos.slice(0, 8).entries()) {
        if (!photo?.base64 || !photo?.filename) continue;
        const path = `applications/${existing.id}/work-photo-${Date.now()}-${i}-${sanitizeFilename(photo.filename)}`;
        const { error: upErr } = await supabase.storage.from('subcontractor-docs').upload(path, b64ToBuffer(photo.base64), {
          contentType: photo.contentType || 'application/octet-stream',
        });
        if (!upErr) photoStoragePaths.push(path);
      }
    }

    const { error: updateError } = await supabase.from('subcontractor_applications').update({
      status: 'submitted',
      company_name: companyName,
      contact_name: contactName,
      contact_phone: contactPhone,
      contact_email: contactEmail,
      street: street,
      unit: unit,
      city: city,
      state: state,
      zip: zip,
      services_offered: servicesOffered,
      notes: (body.notes || '').trim() || null,
      ...(w9StoragePath ? { w9_storage_path: w9StoragePath } : {}),
      ...(coiStoragePath ? { coi_storage_path: coiStoragePath } : {}),
      ...(photoStoragePaths.length > 0 ? { photo_storage_paths: photoStoragePaths } : {}),
      insurance_agent_name: agentName,
      insurance_agent_email: agentEmail,
      insurance_agent_phone: gl?.agent_phone || null,
      insurance_policies: insurance.policies,
      has_license: typeof body.hasLicense === 'boolean' ? body.hasLicense : null,
      submitted_at: new Date().toISOString(),
    }).eq('id', existing.id);

    if (updateError) return Response.json({ error: updateError.message }, { status: 500 });

    const exempt = exemptPolicies(insurance.policies).map(p => POLICY_NAMES[p.type].toLowerCase()).join(' and ');
    await supabase.from('notifications').insert({
      job_id: null,
      message: `${companyName} submitted their subcontractor application. Review it under Subcontractors.${exempt ? ` They say they are exempt from ${exempt}, so follow up.` : ''}`,
    });

    // Confirms receipt to the applicant right away — separate from
    // buildSubApplicationApprovedEmail/DeclinedEmail, which only go out
    // once the office actually reviews it, which can take days.
    if (contactEmail) {
      try {
        const { subject, html, text } = buildSubApplicationReceivedEmail({ companyName });
        const { provider, messageId } = await sendMail({ to: contactEmail, subject, html, text, category: 'sub_application_received' });
        await logCommunication({ category: 'sub_application_received', toEmail: contactEmail, subject, status: 'sent', provider, messageId });
      } catch (mailErr) {
        await logCommunication({ category: 'sub_application_received', toEmail: contactEmail, status: 'failed', errorMessage: mailErr.message });
        console.error('Failed to send subcontractor application confirmation:', mailErr.message);
      }
    }

    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: err.message || 'Something went wrong.' }, { status: 500 });
  }
}
