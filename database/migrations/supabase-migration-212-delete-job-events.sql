-- Run in Supabase SQL Editor after migration 211. Safe to re-run.
--
-- Deleting a project now deletes everything scheduled on it. Migration 108
-- set schedule_events.job_id to null instead, which left entries behind with
-- no project. Entries already orphaned that way cannot be told apart from
-- ones made without a project, so delete those from the Calendar by hand.

alter table schedule_events drop constraint if exists schedule_events_job_id_fkey;
alter table schedule_events add constraint schedule_events_job_id_fkey
  foreign key (job_id) references jobs(id) on delete cascade;

-- Copies already pushed to Google or Microsoft calendars are queued here and
-- removed by the next calendar sync. Only the server reads this table.
create table if not exists calendar_sync_removals (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references integration_connections(id) on delete cascade,
  external_event_id text not null,
  created_at timestamptz not null default now()
);
alter table calendar_sync_removals enable row level security;

create or replace function queue_calendar_removal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Nothing to queue when the calendar connection itself is being removed.
  insert into calendar_sync_removals (connection_id, external_event_id)
  select old.connection_id, old.external_event_id
  where exists (select 1 from integration_connections where id = old.connection_id);
  -- Drop any cached "personal" copy right away.
  delete from external_busy_events
  where connection_id = old.connection_id and external_event_id = old.external_event_id;
  return old;
end;
$$;

drop trigger if exists calendar_sync_events_queue_removal on calendar_sync_events;
create trigger calendar_sync_events_queue_removal
  after delete on calendar_sync_events
  for each row execute function queue_calendar_removal();
