-- Run in Supabase SQL Editor after migration 212. Safe to re-run.
--
-- A single schedule item can name the subcontractor doing it and, if wanted,
-- a start time. Both are optional.

alter table job_phases add column if not exists company_id uuid references companies(id) on delete set null;
alter table job_phases add column if not exists start_time time;
create index if not exists job_phases_company_idx on job_phases (company_id);
