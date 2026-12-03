-- Undo 198. Preferences, snoozes and walkthrough notes are deleted. Turning the switch off is
-- usually enough.
begin;
drop table if exists job_walkthroughs;
drop table if exists job_snoozes;
drop table if exists staff_preferences;
alter table app_settings drop column if exists feature_new_layout;
commit;
