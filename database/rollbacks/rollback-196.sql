-- Undo 196. Follow up history and pauses are deleted. Turning this off in
-- Settings is usually enough.
begin;
drop trigger if exists followup_schedule_since on app_settings;
drop function if exists trg_followup_schedule_since();
drop table if exists estimate_followups;
alter table app_settings drop column if exists feature_send_preview;
alter table app_settings drop column if exists feature_followup_schedule;
alter table app_settings drop column if exists followup_schedule_since;
commit;
