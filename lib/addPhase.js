// Adding one item to a job's schedule. Used by the schedule popup.
import { recomputeSequentialDates, insertPhaseChronologically } from './scheduleDates.js';
import { phaseSpan, jobDatePatch, crewFields, crewError } from './quickSchedule.js';
import { PROJECT_COORDINATION_TYPE } from './constants.js';

const isWeekend = day => [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());

export async function addPhase(supabase, job, fields) {
  const { data, error: readError } = await supabase.from('job_phases').select('*').eq('job_id', job.id).order('sort_order', { ascending: true });
  if (readError) throw new Error(readError.message);
  // While a draft is waiting for review the new item joins it.
  const draft = data.filter(p => p.status === 'draft');
  const target = draft.length ? draft : data.filter(p => p.status !== 'draft');

  const [computed] = recomputeSequentialDates([{
    label: String(fields.label || '').trim() || fields.trade || 'Project work',
    trade: fields.trade || null,
    duration_days: Math.max(1, Math.round(Number(fields.days)) || 1),
    preferred_start_day: fields.preferredStartDay || null,
    // A weekend date picked by hand is kept.
    allow_weekend_work: !!fields.weekends || isWeekend(fields.start),
    work_location: fields.workLocation || 'indoor',
  }], fields.start);
  // Slotted in by date. Only project coordination, time when nothing else
  // happens, moves later items. Everything else keeps the dates it has.
  computed.isNew = true;
  let merged;
  if (fields.trade === PROJECT_COORDINATION_TYPE) merged = insertPhaseChronologically(target, computed, { bumpDates: true });
  else {
    let at = target.length;
    for (let i = 0; i < target.length; i++) {
      if (computed.start_date < target[i].start_date) { at = i; break; }
      if (computed.start_date <= target[i].end_date) at = i + 1;
    }
    merged = [...target.slice(0, at), computed, ...target.slice(at)].map((p, i) => ({ ...p, sort_order: i }));
  }
  const sortOrder = merged.find(p => p.isNew).sort_order;

  const row = {
    job_id: job.id, status: draft.length ? 'draft' : 'published', phase_key: 'custom', source: 'manual', needs_review: false, sort_order: sortOrder,
    label: computed.label, trade: computed.trade, duration_days: computed.duration_days, start_date: computed.start_date, end_date: computed.end_date,
    preferred_start_day: computed.preferred_start_day || null, allow_weekend_work: computed.allow_weekend_work, work_location: computed.work_location,
    ...crewFields({ companyId: fields.companyId, time: fields.time }),
  };
  const { error: insertError } = await supabase.from('job_phases').insert(row);
  if (insertError) throw new Error(crewError(insertError.message));

  const moved = await Promise.all(merged.filter(p => !p.isNew).map(p => supabase.from('job_phases')
    .update({ sort_order: p.sort_order, start_date: p.start_date, end_date: p.end_date }).eq('id', p.id)));
  const failed = moved.find(r => r.error);
  if (failed) throw new Error(`Added, but later items did not move: ${failed.error.message}`);

  // The first item dates the job. After that the job's dates follow the items.
  if (draft.length || (target.length && !job.scheduled_start_date)) return row;
  const span = phaseSpan([...merged.filter(p => !p.isNew), row]);
  const patch = target.length ? span : jobDatePatch(job, span);
  const { error: jobError } = await supabase.from('jobs').update(patch).eq('id', job.id);
  if (jobError) throw new Error(`Added, but the job dates were not updated: ${jobError.message}`);
  return row;
}
