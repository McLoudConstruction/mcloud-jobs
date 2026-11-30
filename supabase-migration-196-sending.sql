-- 196: sending estimates. An email preview before Send, and follow ups on days
-- 1, 3, 7, 14 and 25 with a pause for each estimate. Both are switched off until
-- an owner turns them on. Additive and safe to run more than once.
begin;

alter table app_settings add column if not exists feature_send_preview boolean not null default false;
alter table app_settings add column if not exists feature_followup_schedule boolean not null default false;
alter table app_settings add column if not exists followup_schedule_since date;

-- The new follow ups apply to estimates sent from the day they are switched on.
create or replace function trg_followup_schedule_since()
returns trigger language plpgsql as $$
begin
  if new.feature_followup_schedule and not coalesce(old.feature_followup_schedule, false) then
    new.followup_schedule_since := (now() at time zone 'America/Chicago')::date;
  end if;
  return new;
end;
$$;
drop trigger if exists followup_schedule_since on app_settings;
create trigger followup_schedule_since before update on app_settings
  for each row execute function trg_followup_schedule_since();

-- Staff only. Not on jobs, because customers can read their own job.
create table if not exists estimate_followups (
  job_id uuid primary key references jobs(id) on delete cascade,
  paused boolean not null default false,
  sent_on date,
  days integer[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table estimate_followups enable row level security;
drop policy if exists "Admin full access to estimate_followups" on estimate_followups;
create policy "Admin full access to estimate_followups" on estimate_followups for all
  using (is_admin()) with check (is_admin());

commit;
