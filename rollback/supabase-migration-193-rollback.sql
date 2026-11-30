-- Undo 193. The app then greets people by full name.
begin;
drop trigger if exists jobs_client_first_name on jobs;
drop trigger if exists contacts_client_first_name on contacts;
drop function if exists trg_jobs_client_first_name();
drop function if exists trg_contacts_client_first_name();
drop function if exists _contact_first_name(uuid, text);
alter table jobs drop column if exists client_first_name;
commit;
