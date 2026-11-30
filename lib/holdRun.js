// Holds, for the daily run.
import { isoDay, longDate } from './estimateModel.js';

// Jobs on hold get no automatic estimate reminders. A failed read throws, so
// nothing is sent when we cannot tell.
export async function heldJobIds(client, settings) {
  if (!settings?.feature_job_hold) return new Set();
  const { data, error } = await client.from('job_holds').select('job_id');
  if (error) throw new Error(error.message);
  return new Set((data || []).map(h => h.job_id));
}

export async function remindHolds(client, now = new Date()) {
  const { data: settings, error: settingsError } = await client.from('app_settings').select('*').eq('id', 1).maybeSingle();
  if (settingsError) throw new Error(settingsError.message);
  if (!settings?.feature_job_hold) return 0;
  const today = isoDay(now.toISOString(), settings.timezone || 'America/Chicago');
  const { data, error } = await client.from('job_holds').select('*').lte('follow_up_on', today).is('reminded_on', null);
  if (error) throw new Error(error.message);
  let sent = 0;
  for (const hold of data || []) {
    const { error: noteError } = await client.from('notifications').insert({
      job_id: hold.job_id,
      message: `Follow up on a job on hold (${longDate(hold.follow_up_on)}): ${hold.reason}`,
    });
    if (noteError) throw new Error(noteError.message);
    await client.from('job_holds').update({ reminded_on: today }).eq('job_id', hold.job_id);
    sent++;
  }
  return sent;
}
