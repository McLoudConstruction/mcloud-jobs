drop function if exists customer_portal_jobs();
drop function if exists portal_v3_enabled();
alter table app_settings drop column if exists feature_portal_v3;
alter table job_updates drop column if exists headline;
drop trigger if exists jobs_portal_slug on jobs;
drop function if exists trg_jobs_portal_slug();
drop index if exists jobs_portal_slug_key;
alter table jobs drop column if exists portal_slug, drop column if exists portal_project_name;
