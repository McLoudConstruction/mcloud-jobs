import { getAdminClient } from '../supabaseAdmin';
import { getValidAccessToken } from './tokens';
import { upsertGoogleJobEvent, upsertGoogleTimedEvent, listGoogleBusyEvents, deleteGoogleEvent } from './googleCalendar';
import { upsertMicrosoftJobEvent, upsertMicrosoftTimedEvent, listMicrosoftBusyEvents, deleteMicrosoftEvent } from './microsoftCalendar';
import { eventDetails, leadAddress } from '../eventDetails';
import { jobStartTime, pushLocation } from '../calendarPush';

const PUSHERS = { google: upsertGoogleJobEvent, microsoft: upsertMicrosoftJobEvent };
const TIMED_PUSHERS = { google: upsertGoogleTimedEvent, microsoft: upsertMicrosoftTimedEvent };
const PULLERS = { google: listGoogleBusyEvents, microsoft: listMicrosoftBusyEvents };
const REMOVERS = { google: deleteGoogleEvent, microsoft: deleteMicrosoftEvent };

// Fallback only — the real value is Settings, Company, Business timezone
// (app_settings.timezone, migration 112), read fresh per sync below. Used
// if that column is somehow still null (a fresh install before running
// migration 112). schedule_events.event_date/event_time are naive
// wall-clock values entered through a browser date/time picker (no
// timezone attached), meant as this local time. This server runs on
// Vercel, whose functions run in UTC, so `new Date('2026-09-17T15:15:00')`
// here parses as 15:15 UTC, not 15:15 local — a straight "3:15pm shows up
// as 10:15am" 5-hour bug (for Central time; the exact shift depends on
// the configured zone). Job/bid-walk pushes don't need this: their source
// columns (scheduled_start_date is date-only/all-day; bid_walk_
// scheduled_at is already a real timestamptz written from the BROWSER's
// own local time via `new Date(value).toISOString()`) never go through a
// naive server-side parse in the first place.
const DEFAULT_TIMEZONE = 'America/Chicago';

// Converts a naive local wall-clock date+time in `timeZone` to the correct
// UTC Date, without a timezone library — Intl.DateTimeFormat is enough.
// One pass: treat the wall-clock as if it were UTC, ask what that instant
// actually reads as in `timeZone`, and correct by the difference. DST
// transitions are rare enough (and this is a single business's own
// calendar, not a scheduling system spanning them) that one pass is
// plenty — no iteration needed.
function zonedTimeToUTC(dateStr, timeStr, timeZone) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute, second = 0] = timeStr.split(':').map(Number);
  const asIfUTC = new Date(Date.UTC(year, month - 1, day, hour, minute, second));

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(asIfUTC).reduce((acc, p) => { acc[p.type] = p.value; return acc; }, {});
  const readsAs = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);

  return new Date(asIfUTC.getTime() - (readsAs - asIfUTC.getTime()));
}

// Push: any job with a scheduled_start_date in the last 30 days or the
// future gets created/updated as an all-day event on the connection's
// calendar. Older jobs are left alone — no point syncing history.
// Pull: events in the next 60 days from the connection's calendar are
// cached as "busy" blocks for the office to see.
export async function syncConnection(connection) {
  const admin = getAdminClient();
  const accessToken = await getValidAccessToken(connection);
  const pusher = PUSHERS[connection.provider];
  const puller = PULLERS[connection.provider];
  if (!pusher || !puller) return { pushed: 0, pulled: 0 }; // e.g. quickbooks — not a calendar provider

  const { data: appSettings } = await admin.from('app_settings').select('timezone').eq('id', 1).maybeSingle();
  const businessTimezone = appSettings?.timezone || DEFAULT_TIMEZONE;

  // --- remove copies of entries deleted here (queued by migration 212) ---
  // A failed removal stays queued for the next run, and is still kept out of
  // the personal overlay below.
  const stillQueued = [];
  const { data: removals, error: removalsError } = await admin
    .from('calendar_sync_removals').select('id, external_event_id').eq('connection_id', connection.id);
  if (removalsError) console.error(`Calendar removal lookup failed (${connection.provider}):`, removalsError.message);
  for (const removal of removals || []) {
    try {
      await REMOVERS[connection.provider](accessToken, removal.external_event_id);
      const { error } = await admin.from('calendar_sync_removals').delete().eq('id', removal.id);
      if (error) throw new Error(error.message);
    } catch (err) {
      stillQueued.push(removal.external_event_id);
      console.error(`Calendar removal failed (${connection.provider}):`, err.message);
    }
  }

  // --- push job events ---
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 30);
  const { data: jobs } = await admin
    .from('jobs')
    .select('id, project_number, customer_name, scheduled_start_date, scheduled_end_date, project_address, project_street, project_city, project_state, project_zip')
    .not('scheduled_start_date', 'is', null)
    .gte('scheduled_start_date', cutoff.toISOString().slice(0, 10));

  const { data: existingLinks } = await admin
    .from('calendar_sync_events')
    .select('id, job_id, external_event_id')
    .eq('connection_id', connection.id);
  const linkByJob = Object.fromEntries((existingLinks || []).map(l => [l.job_id, l]));

  // Start times on the schedule, so a one day job lands at its time.
  const { data: timed, error: timedError } = await admin
    .from('job_phases')
    .select('job_id, status, start_date, end_date, start_time')
    .eq('status', 'published').not('start_time', 'is', null)
    .gte('end_date', cutoff.toISOString().slice(0, 10));
  if (timedError) console.error(`Calendar start time lookup failed (${connection.provider}):`, timedError.message);

  let pushed = 0;
  for (const job of jobs || []) {
    const link = linkByJob[job.id];
    try {
      const location = pushLocation(job);
      const entry = {
        title: `Project #${job.project_number} — ${job.customer_name || 'Job'}`,
        description: [location, `McLoud Jobs — project #${job.project_number}`].filter(Boolean).join('\n'),
        location,
      };
      const time = TIMED_PUSHERS[connection.provider] ? jobStartTime(job, timed || []) : null;
      let event;
      // A failed time lookup leaves entries as they are rather than turning
      // timed ones back into all day ones.
      if (timedError && link) continue;
      if (time) {
        const start = zonedTimeToUTC(job.scheduled_start_date, time, businessTimezone);
        const end = new Date(start.getTime() + 60 * 60 * 1000);
        event = await TIMED_PUSHERS[connection.provider](accessToken, link?.external_event_id, { ...entry, startISO: start.toISOString(), endISO: end.toISOString() });
      } else {
        event = await pusher(accessToken, link?.external_event_id, { ...entry, startDate: job.scheduled_start_date, endDate: job.scheduled_end_date });
      }
      if (link) {
        await admin.from('calendar_sync_events').update({ last_pushed_at: new Date().toISOString() }).eq('id', link.id);
      } else {
        await admin.from('calendar_sync_events').insert({ connection_id: connection.id, job_id: job.id, external_event_id: event.id });
      }
      pushed++;
    } catch (err) {
      console.error(`Calendar push failed for job ${job.id} (${connection.provider}):`, err.message);
    }
  }

  // --- push bid walks / inspections (leads scheduled but not yet
  // converted to a job) — a separate loop from job events above since
  // these link via opportunity_id, not job_id, and need a specific time
  // rather than an all-day block.
  const timedPusher = TIMED_PUSHERS[connection.provider];
  let pushedBidWalks = 0;
  if (timedPusher) {
    const { data: opportunities } = await admin
      .from('opportunities')
      .select('id, contact_name, project, bid_walk_scheduled_at, address, site_address, job:jobs(*)')
      .not('bid_walk_scheduled_at', 'is', null)
      .gte('bid_walk_scheduled_at', cutoff.toISOString());

    const { data: existingOppLinks } = await admin
      .from('calendar_sync_events')
      .select('id, opportunity_id, external_event_id')
      .eq('connection_id', connection.id)
      .not('opportunity_id', 'is', null);
    const linkByOpp = Object.fromEntries((existingOppLinks || []).map(l => [l.opportunity_id, l]));

    for (const opp of opportunities || []) {
      const link = linkByOpp[opp.id];
      try {
        const start = new Date(opp.bid_walk_scheduled_at);
        const end = new Date(start.getTime() + 60 * 60 * 1000); // 1hr block
        const event = await timedPusher(accessToken, link?.external_event_id, {
          title: `Bid walk — ${opp.contact_name || 'Lead'}${opp.project ? ` (${opp.project})` : ''}`,
          description: [pushLocation(opp.job) || leadAddress(opp), 'McLoud Jobs — scheduled bid walk / inspection'].filter(Boolean).join('\n'),
          location: pushLocation(opp.job) || leadAddress(opp),
          startISO: start.toISOString(),
          endISO: end.toISOString(),
        });
        if (link) {
          await admin.from('calendar_sync_events').update({ last_pushed_at: new Date().toISOString() }).eq('id', link.id);
        } else {
          await admin.from('calendar_sync_events').insert({ connection_id: connection.id, opportunity_id: opp.id, external_event_id: event.id });
        }
        pushedBidWalks++;
      } catch (err) {
        console.error(`Calendar push failed for bid walk ${opp.id} (${connection.provider}):`, err.message);
      }
    }
  }

  // --- push manually-created schedule events (Calendar page "New Event")
  // --- distinct from both loops above: not tied to a job's own schedule
  // dates or a lead's bid-walk time, so nothing pushed them until now (see
  // migration 110's note — this table existed for a while with nothing
  // reading it for sync). Timed if an event_time was given, otherwise a
  // single all-day block.
  let pushedScheduleEvents = 0;
  if (timedPusher) {
    const { data: scheduleEvents, error: eventsError } = await admin
      .from('schedule_events')
      .select('id, event_type, description, event_date, event_time, job:jobs(*), lead:opportunities(*)')
      .gte('event_date', cutoff.toISOString().slice(0, 10));
    if (eventsError) console.error(`Calendar schedule event lookup failed (${connection.provider}):`, eventsError.message);

    const { data: existingEventLinks } = await admin
      .from('calendar_sync_events')
      .select('id, schedule_event_id, external_event_id')
      .eq('connection_id', connection.id)
      .not('schedule_event_id', 'is', null);
    const linkByEvent = Object.fromEntries((existingEventLinks || []).map(l => [l.schedule_event_id, l]));

    for (const ev of scheduleEvents || []) {
      const link = linkByEvent[ev.id];
      const { heading: title, address, note } = eventDetails(ev, ev.job, ev.lead);
      const location = pushLocation(ev.job) || address;
      const details = [location, note, 'McLoud Jobs scheduled event'].filter(Boolean).join('\n');
      try {
        let event;
        if (ev.event_time) {
          const start = zonedTimeToUTC(ev.event_date, ev.event_time, businessTimezone);
          const end = new Date(start.getTime() + 60 * 60 * 1000); // 1hr block, same as bid walks
          event = await timedPusher(accessToken, link?.external_event_id, {
            title, description: details, location, startISO: start.toISOString(), endISO: end.toISOString(),
          });
        } else {
          event = await pusher(accessToken, link?.external_event_id, {
            title, description: details, location, startDate: ev.event_date, endDate: ev.event_date,
          });
        }
        if (link) {
          await admin.from('calendar_sync_events').update({ last_pushed_at: new Date().toISOString() }).eq('id', link.id);
        } else {
          await admin.from('calendar_sync_events').insert({ connection_id: connection.id, schedule_event_id: ev.id, external_event_id: event.id });
        }
        pushedScheduleEvents++;
      } catch (err) {
        console.error(`Calendar push failed for schedule event ${ev.id} (${connection.provider}):`, err.message);
      }
    }
  }

  // --- pull busy events ---
  const now = new Date();
  const future = new Date();
  future.setDate(future.getDate() + 60);
  let pulled = 0;
  try {
    const found = await puller(accessToken, now.toISOString(), future.toISOString());
    // Entries we pushed come back from the provider. They are already on the
    // calendar, so they are not cached again as personal time.
    const ours = new Set(stillQueued);
    for (let from = 0; ; from += 1000) {
      const { data: links, error } = await admin.from('calendar_sync_events')
        .select('external_event_id').eq('connection_id', connection.id).order('id').range(from, from + 999);
      if (error) throw new Error(error.message);
      (links || []).forEach(l => ours.add(l.external_event_id));
      if (!links || links.length < 1000) break;
    }
    const events = found.filter(e => !ours.has(e.externalEventId));
    // Replace this connection's cached window each run — simplest way to
    // drop events that were deleted or moved on the provider's side.
    await admin.from('external_busy_events').delete().eq('connection_id', connection.id);
    if (events.length) {
      await admin.from('external_busy_events').insert(events.map(e => ({
        connection_id: connection.id,
        external_event_id: e.externalEventId,
        title: e.title,
        start_at: e.startAt,
        end_at: e.endAt,
        last_synced_at: new Date().toISOString(),
      })));
    }
    pulled = events.length;
  } catch (err) {
    console.error(`Calendar pull failed (${connection.provider}):`, err.message);
  }

  return { pushed, pushedBidWalks, pushedScheduleEvents, pulled };
}
