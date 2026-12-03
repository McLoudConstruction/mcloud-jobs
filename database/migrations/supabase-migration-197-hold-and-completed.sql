-- 197: putting a job on hold with a reason and a follow up date, and the switch
-- for the Completed table. Off until an owner turns it on. Additive and safe to
-- run more than once.
begin;

alter table app_settings add column if not exists feature_job_hold boolean not null default false;

-- Staff only. Not on jobs, because customers can read their own job.
create table if not exists job_holds (
  job_id uuid primary key references jobs(id) on delete cascade,
  reason text not null check (length(btrim(reason)) between 1 and 500),
  follow_up_on date not null,
  reminded_on date,
  created_by text,
  created_at timestamptz not null default now()
);
alter table job_holds enable row level security;
drop policy if exists "Admin full access to job_holds" on job_holds;
create policy "Admin full access to job_holds" on job_holds for all
  using (is_admin()) with check (is_admin());

commit;
