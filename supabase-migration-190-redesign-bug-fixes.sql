-- 190: first database bug fixes. Safe to run more than once. Deletes nothing.
-- Undo: rollback/supabase-migration-190-rollback.sql
begin;

-- Columns that migration 129 skipped when the table already existed.
alter table if exists public.deferred_scope_items
  add column if not exists source_scope_option_id uuid,
  add column if not exists source_group_id uuid;

-- Price book save (error 42P10).
do $$
declare dupes text;
begin
  if to_regclass('public.material_prices') is null then
    raise notice 'material_prices not found; skipped';
    return;
  end if;
  select string_agg(k, ', ') into dupes from (
    select lower(btrim(item_name)) as k from public.material_prices
    group by 1 having count(*) > 1) d;
  if dupes is not null then
    raise exception 'Duplicate price book names (differ only by spaces or capitals): %. Nothing changed. Rename or merge them, then run again.', dupes;
  end if;
  alter table public.material_prices
    add column if not exists item_key text generated always as (lower(btrim(item_name))) stored;
  create unique index if not exists material_prices_item_key_uq on public.material_prices (item_key);
  -- Lets the current app's save (on conflict item_name) work before any code change.
  create unique index if not exists material_prices_item_name_uq on public.material_prices (item_name);
end $$;

commit;
