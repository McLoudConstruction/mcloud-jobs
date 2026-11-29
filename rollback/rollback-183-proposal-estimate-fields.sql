-- Undoes migration 183. Anything typed into the dropped columns is lost.
-- Roll back 184 to 187 first, and deploy the earlier app code.
drop trigger if exists yy_sync_gc_groups on estimate_groups;
drop trigger if exists yy_sync_gc_financials on job_financials;
drop trigger if exists yy_sync_gc_jobs on jobs;
drop function if exists trg_sync_general_conditions();
drop function if exists sync_general_conditions(uuid);
drop policy if exists "Customers can view their estimator photo" on storage.objects;
drop policy if exists "Staff can view staff photos" on storage.objects;
drop policy if exists "Staff manage their own photo" on storage.objects;
drop function if exists can_view_preparer_photo(text);
drop function if exists get_estimate_preparer(uuid);
drop function if exists update_my_staff_profile(text, text);
-- Restore toggle_estimate_alternate and pick_scope_option by re-running
-- supabase-migration-129-estimate-groups.sql (safe to re-run).
drop index if exists estimate_groups_one_general_conditions;
alter table estimate_groups drop column if exists is_general_conditions, drop column if exists duration_days;
alter table estimate_scope_options drop column if exists duration_days;
alter table jobs drop column if exists project_title, drop column if exists recommendation_note,
  drop column if exists recommended_scope_option_id, drop column if exists prepared_by,
  drop column if exists payment_terms, drop column if exists estimate_valid_days,
  drop column if exists estimate_valid_until, drop column if exists estimate_timeline;
alter table app_settings drop column if exists welcome_video_url, drop column if exists company_phone,
  drop column if exists company_email, drop column if exists company_address, drop column if exists company_website,
  drop column if exists default_payment_terms_residential, drop column if exists default_payment_terms_commercial,
  drop column if exists default_estimate_valid_days, drop column if exists estimate_warranty_text;
alter table staff_users drop column if exists photo_storage_path, drop column if exists bio;
-- The empty 'staff-photos' bucket can be deleted from the Storage screen.
