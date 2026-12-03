-- Undo 197. Holds and their reasons are deleted. Turning this off in Settings is
-- usually enough.
begin;
drop table if exists job_holds;
alter table app_settings drop column if exists feature_job_hold;
commit;
