-- Run in Supabase SQL Editor after migration 182. Safe to re-run.
--
-- Portal rebuild, Phase 1: the fields the new estimate needs.
-- Adds columns only. Nothing is renamed or dropped.
-- Rollback: database/rollbacks/rollback-183-proposal-estimate-fields.sql

-- ─── Estimate fields on the job ────────────────────────────────────────
alter table jobs add column if not exists project_title text;
alter table jobs add column if not exists recommendation_note text;
alter table jobs add column if not exists recommended_scope_option_id uuid references estimate_scope_options(id) on delete set null;
alter table jobs add column if not exists prepared_by uuid references staff_users(id) on delete set null;
-- Empty means "use the company default", so a changed default reaches every
-- estimate that never set its own terms. Estimates already sent showed a 50%
-- deposit, so they are pinned to it, once, when the column is first added.
do $$
declare stamp text;
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'jobs' and column_name = 'payment_terms') then
    alter table jobs add column payment_terms jsonb not null default '{}'::jsonb;
    select t.tgname into stamp from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = 'jobs'::regclass and p.proname = 'set_updated_at' limit 1;
    if stamp is not null then execute format('alter table jobs disable trigger %I', stamp); end if;
    update jobs set payment_terms = '{"kind":"deposit_percent","deposit_percent":50}'::jsonb
    where proposal_sent_at is not null
      and (coalesce(jsonb_typeof(additional_terms), 'null') <> 'array'
           or jsonb_array_length(case when jsonb_typeof(additional_terms) = 'array' then additional_terms else '[]'::jsonb end) = 0
           or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(additional_terms) = 'array' then additional_terms else '[]'::jsonb end) e
                      where e ->> 'text' like 'A deposit of 50\% of the total project investment%'));
    if stamp is not null then execute format('alter table jobs enable trigger %I', stamp); end if;
  end if;
end $$;
alter table jobs add column if not exists estimate_valid_days integer;
alter table jobs add column if not exists estimate_valid_until date;
alter table jobs add column if not exists estimate_timeline jsonb not null default '[]'::jsonb;

alter table estimate_scope_options add column if not exists duration_days numeric;
alter table estimate_groups add column if not exists duration_days numeric;
alter table estimate_groups add column if not exists is_general_conditions boolean not null default false;
create unique index if not exists estimate_groups_one_general_conditions
  on estimate_groups (job_id) where is_general_conditions;

-- ─── Company defaults, set once ────────────────────────────────────────
alter table app_settings add column if not exists welcome_video_url text;
alter table app_settings add column if not exists company_phone text;
alter table app_settings add column if not exists company_email text;
alter table app_settings add column if not exists company_address text;
alter table app_settings add column if not exists company_website text;
alter table app_settings add column if not exists default_payment_terms_residential jsonb;
alter table app_settings add column if not exists default_payment_terms_commercial jsonb;
alter table app_settings add column if not exists default_estimate_valid_days integer not null default 30;
alter table app_settings add column if not exists estimate_warranty_text text;

-- The contact lines already printed on the sample estimates.
update app_settings set
  company_phone = coalesce(company_phone, '(816) 434-0517'),
  company_email = coalesce(company_email, 'info@mcloudconstruction.com'),
  company_website = coalesce(company_website, 'mcloudconstruction.com')
where id = 1;

-- ─── Staff photo and short bio ─────────────────────────────────────────
alter table staff_users add column if not exists photo_storage_path text;
alter table staff_users add column if not exists bio text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('staff-photos', 'staff-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Staff can view staff photos" on storage.objects;
create policy "Staff can view staff photos" on storage.objects for select
  using (bucket_id = 'staff-photos' and is_admin());

drop policy if exists "Staff manage their own photo" on storage.objects;
create policy "Staff manage their own photo" on storage.objects for all
  using (bucket_id = 'staff-photos' and is_admin() and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'staff-photos' and is_admin() and (storage.foldername(name))[1] = auth.uid()::text);

-- Staff cannot update their own staff_users row (only an owner can), so this
-- changes exactly the photo and bio and nothing else.
create or replace function update_my_staff_profile(new_photo_path text, new_bio text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not is_admin() then
    raise exception 'Not authorized';
  end if;
  if new_photo_path is not null and split_part(new_photo_path, '/', 1) <> auth.uid()::text then
    raise exception 'That photo does not belong to your account';
  end if;
  if length(coalesce(new_bio, '')) > 400 then
    raise exception 'Please keep your bio under 400 characters';
  end if;
  update staff_users set photo_storage_path = new_photo_path, bio = nullif(btrim(new_bio), '')
  where id = auth.uid();
end;
$$;
revoke all on function update_my_staff_profile(text, text) from public, anon;
grant execute on function update_my_staff_profile(text, text) to authenticated;

-- What a customer may know about the person who prepared their estimate:
-- name, bio and photo. Never email, role or home address.
create or replace function get_estimate_preparer(target_job_id uuid)
returns table(full_name text, bio text, photo_storage_path text)
language sql
stable
security definer
set search_path = public
as $$
  select s.full_name, s.bio, s.photo_storage_path
  from jobs j
  join staff_users s on s.id = j.prepared_by
  where j.id = target_job_id
    and (has_job_portal_access(target_job_id) or is_admin());
$$;
grant execute on function get_estimate_preparer(uuid) to authenticated;

create or replace function can_view_preparer_photo(object_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from staff_users s
    join jobs j on j.prepared_by = s.id
    where s.photo_storage_path = object_name and has_job_portal_access(j.id)
  );
$$;
grant execute on function can_view_preparer_photo(text) to authenticated;

drop policy if exists "Customers can view their estimator photo" on storage.objects;
create policy "Customers can view their estimator photo" on storage.objects for select
  using (bucket_id = 'staff-photos' and can_view_preparer_photo(name));

-- ─── General conditions, charged once ──────────────────────────────────
-- The general conditions row is an ordinary estimate_groups row, so every
-- total, submit and copy step already handles it. Its "included" flag is set
-- here and nowhere else: on whenever any work is being bought (a base scope
-- with a price, a set of Choices, or at least one other Option).
create or replace function sync_general_conditions(target_job_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  job record;
  base_price numeric;
  wanted boolean;
begin
  select estimate_mode, estimate_base_price, estimate_groups_submitted_at into job
  from jobs where id = target_job_id;
  if not found or job.estimate_groups_submitted_at is not null then
    return;
  end if;
  select coalesce(job.estimate_base_price, contract_price, 0) into base_price
  from job_financials where job_id = target_job_id;
  wanted := job.estimate_mode = 'multi'
    or coalesce(base_price, 0) > 0
    or exists (select 1 from estimate_groups
               where job_id = target_job_id and not is_general_conditions and included);
  update estimate_groups set included = wanted
  where job_id = target_job_id and is_general_conditions and included is distinct from wanted;
end;
$$;
revoke all on function sync_general_conditions(uuid) from public, anon, authenticated;

create or replace function trg_sync_general_conditions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if pg_trigger_depth() > 3 then
    return null;
  end if;
  if tg_table_name = 'jobs' then
    perform sync_general_conditions(new.id);
  elsif tg_op = 'DELETE' then
    perform sync_general_conditions(old.job_id);
  else
    perform sync_general_conditions(new.job_id);
  end if;
  return null;
end;
$$;

drop trigger if exists yy_sync_gc_groups on estimate_groups;
create trigger yy_sync_gc_groups after insert or delete or update of included, is_general_conditions on estimate_groups
  for each row execute function trg_sync_general_conditions();
drop trigger if exists yy_sync_gc_financials on job_financials;
create trigger yy_sync_gc_financials after insert or update of contract_price on job_financials
  for each row execute function trg_sync_general_conditions();
drop trigger if exists yy_sync_gc_jobs on jobs;
create trigger yy_sync_gc_jobs after update of estimate_mode, estimate_groups_submitted_at, estimate_base_price on jobs
  for each row execute function trg_sync_general_conditions();

-- Same checks as migration 129, with the words the customer sees, and the
-- general conditions row cannot be switched by hand.
create or replace function toggle_estimate_alternate(target_group_id uuid, include_it boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_job_id uuid;
  locked_at timestamptz;
  is_gc boolean;
begin
  select eg.job_id, j.estimate_groups_submitted_at, eg.is_general_conditions
  into target_job_id, locked_at, is_gc
  from estimate_groups eg
  join jobs j on j.id = eg.job_id
  where eg.id = target_group_id;

  if target_job_id is null then
    raise exception 'That option was not found';
  end if;
  if not has_job_portal_access(target_job_id) then
    raise exception 'Not authorized';
  end if;
  if locked_at is not null then
    raise exception 'Your selections have already been submitted and can no longer be changed';
  end if;
  if is_gc then
    raise exception 'General conditions are added automatically';
  end if;

  update estimate_groups set included = include_it where id = target_group_id;
end;
$$;

create or replace function pick_scope_option(target_job_id uuid, target_option_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  job_mode text;
  locked_at timestamptz;
begin
  if not has_job_portal_access(target_job_id) then
    raise exception 'Not authorized';
  end if;

  select estimate_mode, estimate_groups_submitted_at into job_mode, locked_at
  from jobs where id = target_job_id;

  if job_mode is null then
    raise exception 'Project not found';
  end if;
  if job_mode <> 'multi' then
    raise exception 'This estimate does not have Choices';
  end if;
  if locked_at is not null then
    raise exception 'Your selections have already been submitted and can no longer be changed';
  end if;
  if not exists (select 1 from estimate_scope_options where id = target_option_id and job_id = target_job_id) then
    raise exception 'That choice is not on this estimate';
  end if;

  update jobs set selected_scope_option_id = target_option_id where id = target_job_id;
end;
$$;
