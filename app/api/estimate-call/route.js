import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from '../../../lib/supabaseAdmin';
import { readShareLink } from '../../../lib/shareAccess';
import { loadAvailability, computeSlots, callSettings, pickOffer, slotLabel, localParts } from '../../../lib/consultSlots';
import { buildCallBookedEmail } from '../../../lib/emailTemplates';
import { sendMail } from '../../../lib/sendMail';
import { jobGreeting } from '../../../lib/names';

export const dynamic = 'force-dynamic';

const fail = (error, status = 400) => Response.json({ error }, { status });

// Who is asking: a signed in customer of this project, or someone holding the
// estimate link. Family links cannot book.
async function findJobId(request, admin, body) {
  if (body.token) {
    const link = await readShareLink(admin, body.token, ['proposal']);
    return link?.job_id || null;
  }
  const accessToken = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!accessToken || !body.jobId) return null;
  const asCaller = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: allowed } = await asCaller.rpc('has_job_portal_access', { target_job_id: body.jobId });
  return allowed === true ? body.jobId : null;
}

// POST { action: 'availability' | 'book', jobId? , token?, date?, time?, phone? }
export async function POST(request) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return fail('Server not configured.', 500);
    const admin = getAdminClient();
    const body = await request.json().catch(() => ({}));
    const jobId = await findJobId(request, admin, body);
    if (!jobId) return fail('Please sign in to book a call.', 403);

    const loaded = await loadAvailability(admin);
    if (!loaded.settings?.enabled) return Response.json({ enabled: false });
    const { tz } = loaded;
    const now = new Date();

    const { data: existing, error: readError } = await admin.from('consult_bookings').select('starts_at')
      .eq('job_id', jobId).eq('status', 'booked').gt('starts_at', now.toISOString()).limit(1);
    // The job column arrives with migration 188.
    if (readError) return Response.json({ enabled: false });
    if (existing?.[0]) return Response.json({ enabled: true, booked: slotLabel(new Date(existing[0].starts_at), tz) });

    const slots = computeSlots({ settings: callSettings(loaded.settings), blackouts: loaded.blackouts, busy: loaded.busy, now, tz });

    if (body.action !== 'book') {
      return Response.json({
        enabled: true,
        days: pickOffer(slots, { days: 5, perDay: 6 }).map(d => ({ date: d.date, slots: d.slots.map(s => ({ time: s.time, label: s.label })) })),
      });
    }

    const digits = String(body.phone || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
    if (digits.length !== 10) return fail('Enter a 10 digit phone number.');
    const phone = `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
    const slot = slots.find(s => s.date === body.date && s.time === body.time);
    if (!slot) return fail('That time was just taken. Please pick another.', 409);

    const { data: job } = await admin.from('jobs').select('*').eq('id', jobId).maybeSingle();
    if (!job) return fail('Project not found.', 404);
    const who = job.customer_contact || job.customer_name || 'Customer';
    const { error: bookError } = await admin.from('consult_bookings').insert({
      job_id: jobId,
      starts_at: slot.start,
      ends_at: slot.end,
      source: 'estimate_call',
      note: `10 minute call: ${who}, ${phone}, project ${job.project_number || ''}`.trim(),
    });
    if (bookError) return fail(bookError.code === '23505' ? 'That time was just taken. Please pick another.' : 'The call could not be booked.', bookError.code === '23505' ? 409 : 500);

    await admin.from('notifications').insert({
      job_id: jobId,
      message: `10 minute call booked from the estimate: ${who}, ${slot.label} (${localParts(new Date(slot.start), tz).weekday}). Call ${phone}.`,
    });
    // The booking stands even if the confirmation email does not go out.
    const to = job.billing_email || job.customer_email;
    if (to) await sendMail({ to, ...buildCallBookedEmail({ customerName: jobGreeting(job), whenLabel: slot.label, phone }), jobId, category: 'estimate_call' }).catch(() => {});

    return Response.json({ enabled: true, booked: slot.label });
  } catch {
    return fail('Something went wrong. Please call us instead.', 500);
  }
}
