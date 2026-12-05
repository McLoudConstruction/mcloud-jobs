-- Undoes 228. Roll the app back first. app_settings_for_viewer() keeps listing
-- company_dba, which is harmless once the column is gone.
begin;
drop trigger if exists staff_two_step_security_watch on auth.mfa_factors;
drop trigger if exists staff_login_security_watch on auth.users;
drop function if exists watch_staff_two_step();
drop function if exists watch_staff_login();
drop function if exists record_staff_security_event(uuid, text, text);
drop table if exists security_events;
drop table if exists staff_backup_codes;
alter table app_settings drop column if exists company_dba;
commit;
