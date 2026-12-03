-- Run in Supabase SQL Editor after migration 183. Safe to re-run.
--
-- Every scope line gets a permanent id, so photos, swatches and questions can
-- stay attached to it. Then a table for the pictures tagged to a line.
-- Line shape: { id, text, detail?, note?, amount?, change_type?,
--               compare_key?, swatch_label? }  ("text" is the line title.)
-- Rollback: database/rollbacks/rollback-184-estimate-line-media.sql

-- Gives each line an id. A line that arrives without one but with the same
-- wording as a line already saved takes that line's id and extra fields, so a
-- screen that only knows about "text" cannot wipe them.
create or replace function ensure_scope_line_ids(new_items jsonb, old_items jsonb default null)
returns jsonb
language plpgsql
volatile
set search_path = public
as $$
declare
  result jsonb := '[]'::jsonb;
  item jsonb;
  previous jsonb;
  used text[] := '{}';
  line_id text;
begin
  if new_items is null or jsonb_typeof(new_items) <> 'array' then
    return new_items;
  end if;
  -- Ids the incoming list already carries are spoken for.
  select coalesce(array_agg(e ->> 'id'), '{}') into used
  from jsonb_array_elements(new_items) e
  where jsonb_typeof(e) = 'object' and coalesce(e ->> 'id', '') <> '';

  declare
    seen text[] := '{}';
  begin
    for item in select value from jsonb_array_elements(new_items) loop
      if jsonb_typeof(item) = 'string' then
        item := jsonb_build_object('text', item #>> '{}');
      end if;
      if jsonb_typeof(item) <> 'object' then
        result := result || jsonb_build_array(item);
        continue;
      end if;
      line_id := nullif(item ->> 'id', '');
      if line_id is not null and line_id = any(seen) then
        line_id := null; -- a duplicated line gets its own id
        item := item - 'id';
      end if;
      if line_id is null and old_items is not null and jsonb_typeof(old_items) = 'array' then
        select o into previous
        from jsonb_array_elements(old_items) o
        where jsonb_typeof(o) = 'object'
          and o ->> 'text' = item ->> 'text'
          and coalesce(o ->> 'id', '') <> ''
          and not ((o ->> 'id') = any(used || seen))
        limit 1;
        if previous is not null then
          item := previous || item || jsonb_build_object('id', previous ->> 'id');
          line_id := item ->> 'id';
        end if;
      end if;
      if line_id is null then
        line_id := gen_random_uuid()::text;
        item := item || jsonb_build_object('id', line_id);
      end if;
      seen := seen || line_id;
      result := result || jsonb_build_array(item);
    end loop;
  end;
  return result;
end;
$$;

create or replace function trg_scope_line_ids()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.scope_items := ensure_scope_line_ids(new.scope_items);
  else
    new.scope_items := ensure_scope_line_ids(new.scope_items, old.scope_items);
  end if;
  return new;
end;
$$;

create or replace function trg_base_scope_line_ids()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.estimate_base_scope_items is not null then
    new.estimate_base_scope_items := ensure_scope_line_ids(
      new.estimate_base_scope_items, case when tg_op = 'UPDATE' then old.scope_items end);
  end if;
  return new;
end;
$$;

do $$
declare
  tbl text;
begin
  foreach tbl in array array['jobs', 'estimate_scope_options', 'estimate_groups', 'proposals'] loop
    execute format('drop trigger if exists zz_scope_line_ids on %I', tbl);
    execute format('create trigger zz_scope_line_ids before insert or update of scope_items on %I
                    for each row execute function trg_scope_line_ids()', tbl);
  end loop;
end $$;

drop trigger if exists zz_base_scope_line_ids on jobs;
create trigger zz_base_scope_line_ids before insert or update of estimate_base_scope_items on jobs
  for each row execute function trg_base_scope_line_ids();

-- Backfill. "updated at" stamps are left alone: no wording changes.
do $$
declare
  tbl text;
  trig text;
begin
  foreach tbl in array array['jobs', 'estimate_scope_options', 'estimate_groups', 'proposals'] loop
    select t.tgname into trig from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = tbl::regclass and p.proname = 'set_updated_at' limit 1;
    if trig is not null then execute format('alter table %I disable trigger %I', tbl, trig); end if;
    execute format($q$update %I set scope_items = scope_items
      where jsonb_typeof(scope_items) = 'array'
        and exists (select 1 from jsonb_array_elements(scope_items) e where jsonb_typeof(e) <> 'object' or not (e ? 'id'))$q$, tbl);
    if tbl = 'jobs' then
      update jobs set estimate_base_scope_items = estimate_base_scope_items
      where jsonb_typeof(estimate_base_scope_items) = 'array'
        and exists (select 1 from jsonb_array_elements(estimate_base_scope_items) e where jsonb_typeof(e) <> 'object' or not (e ? 'id'));
    end if;
    if trig is not null then execute format('alter table %I enable trigger %I', tbl, trig); end if;
    trig := null;
  end loop;
end $$;

-- ─── Pictures tagged to a line ─────────────────────────────────────────
create table if not exists estimate_line_media (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  source_kind text not null check (source_kind in ('job', 'option', 'group')),
  source_id uuid not null,
  line_id uuid not null,
  photo_id uuid references job_photos(id) on delete cascade,
  image_url text,
  image_storage_path text,
  kind text not null default 'photo' check (kind in ('photo', 'markup', 'swatch')),
  caption text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  check (num_nonnulls(photo_id, image_url, image_storage_path) >= 1),
  check (image_url is null or image_url ~* '^https://')
);
create index if not exists estimate_line_media_job_idx on estimate_line_media (job_id);
create unique index if not exists estimate_line_media_photo_once
  on estimate_line_media (job_id, line_id, photo_id) where photo_id is not null;

-- Putting a walkthrough photo on the estimate shares it with the customer.
create or replace function trg_share_tagged_photo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  photo record;
begin
  if new.photo_id is null then
    return new;
  end if;
  select job_id, source_work_order_photo_id into photo from job_photos where id = new.photo_id;
  if photo.job_id is distinct from new.job_id then
    raise exception 'That photo belongs to a different project';
  end if;
  update job_photos set is_internal = false where id = new.photo_id and is_internal;
  if photo.source_work_order_photo_id is not null then
    update work_order_photos set is_internal = false where id = photo.source_work_order_photo_id;
  end if;
  return new;
end;
$$;
drop trigger if exists zz_share_tagged_photo on estimate_line_media;
create trigger zz_share_tagged_photo before insert or update of photo_id on estimate_line_media
  for each row execute function trg_share_tagged_photo();

alter table estimate_line_media enable row level security;
drop policy if exists "Admin full access to estimate_line_media" on estimate_line_media;
create policy "Admin full access to estimate_line_media" on estimate_line_media for all
  using (is_admin()) with check (is_admin());
-- Customers see a tagged photo only while the photo itself is shared.
drop policy if exists "Customers can view media on their own estimate" on estimate_line_media;
create policy "Customers can view media on their own estimate" on estimate_line_media for select
  using (
    has_job_portal_access(job_id)
    and (photo_id is null or exists (
      select 1 from job_photos p where p.id = photo_id and p.job_id = estimate_line_media.job_id and not p.is_internal))
  );

-- Swatch files uploaded for a line.
create or replace function can_view_line_media_file(object_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from estimate_line_media m
    where m.image_storage_path = object_name and m.photo_id is null and has_job_portal_access(m.job_id)
      and split_part(object_name, '/', 1) = m.job_id::text
  );
$$;
grant execute on function can_view_line_media_file(text) to authenticated;
drop policy if exists "Customers can view swatches on their estimate" on storage.objects;
create policy "Customers can view swatches on their estimate" on storage.objects for select
  using (bucket_id = 'job-photos' and can_view_line_media_file(name));
