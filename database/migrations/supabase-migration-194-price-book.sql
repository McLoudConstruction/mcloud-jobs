-- 194: the price book. One list of costs for material, labor, supervision and
-- subcontractor items, with history and company defaults. The old material
-- price list stays and is kept in step. Needs 190. Safe to run more than once.
begin;

alter table app_settings add column if not exists default_margin_percent numeric(5,2) not null default 25
  check (default_margin_percent >= 0 and default_margin_percent < 100);
alter table app_settings add column if not exists default_material_tax_percent numeric(6,3)
  check (default_material_tax_percent >= 0 and default_material_tax_percent < 100);

create table if not exists price_book_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  name_key text generated always as (lower(btrim(name))) stored,
  cost_type text not null default 'material'
    check (cost_type in ('material', 'labor', 'supervision', 'subcontractor')),
  unit text,
  unit_cost numeric(12,2) not null default 0 check (unit_cost >= 0),
  margin_percent numeric(5,2) check (margin_percent >= 0 and margin_percent < 100),
  trade text,
  notes text,
  active boolean not null default true,
  legacy_material_price_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists price_book_items_type_name_idx on price_book_items (cost_type, name_key);

create table if not exists price_book_item_history (
  id bigint generated always as identity primary key,
  item_id uuid not null references price_book_items(id) on delete cascade,
  changed_at timestamptz not null default now(),
  changed_by uuid,
  name text,
  unit text,
  unit_cost numeric(12,2),
  margin_percent numeric(5,2),
  active boolean
);
create index if not exists price_book_item_history_item_idx on price_book_item_history (item_id, changed_at desc);

alter table price_book_items enable row level security;
alter table price_book_item_history enable row level security;
drop policy if exists "Admin full access to price_book_items" on price_book_items;
create policy "Admin full access to price_book_items" on price_book_items for all
  using (is_admin()) with check (is_admin());
drop policy if exists "Admin reads price_book_item_history" on price_book_item_history;
create policy "Admin reads price_book_item_history" on price_book_item_history for select
  using (is_admin());

create or replace function trg_price_book_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists price_book_touch on price_book_items;
create trigger price_book_touch before update on price_book_items
  for each row execute function trg_price_book_touch();

create or replace function trg_price_book_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT'
     or row(old.name, old.unit, old.unit_cost, old.margin_percent, old.active)
        is distinct from row(new.name, new.unit, new.unit_cost, new.margin_percent, new.active) then
    insert into price_book_item_history (item_id, changed_by, name, unit, unit_cost, margin_percent, active)
    values (new.id, auth.uid(), new.name, new.unit, new.unit_cost, new.margin_percent, new.active);
  end if;
  return new;
end;
$$;
revoke all on function trg_price_book_history() from public, anon, authenticated;
drop trigger if exists price_book_history on price_book_items;
create trigger price_book_history after insert or update on price_book_items
  for each row execute function trg_price_book_history();

-- Copy the existing material prices in.
insert into price_book_items (name, cost_type, unit, unit_cost, legacy_material_price_id)
select btrim(m.item_name), 'material', m.unit_label, greatest(m.unit_price, 0), m.id
from material_prices m
where coalesce(btrim(m.item_name), '') <> ''
on conflict (cost_type, name_key) do nothing;

-- Keep the two lists in step while the old estimate screen still uses
-- material_prices. A problem here never blocks the save that caused it.
create or replace function trg_material_prices_to_book()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if pg_trigger_depth() > 1 or coalesce(btrim(new.item_name), '') = '' then return new; end if;
  begin
    insert into price_book_items (name, cost_type, unit, unit_cost, legacy_material_price_id)
    values (btrim(new.item_name), 'material', new.unit_label, greatest(new.unit_price, 0), new.id)
    on conflict (cost_type, name_key) do update
      set unit_cost = excluded.unit_cost,
          unit = coalesce(nullif(excluded.unit, ''), price_book_items.unit),
          legacy_material_price_id = excluded.legacy_material_price_id,
          active = true;
  exception when others then
    raise warning 'price book not updated: %', sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function trg_material_prices_to_book() from public, anon, authenticated;
drop trigger if exists material_prices_to_book on material_prices;
create trigger material_prices_to_book after insert or update on material_prices
  for each row execute function trg_material_prices_to_book();

create or replace function trg_price_book_to_material_prices()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  hit uuid;
begin
  if pg_trigger_depth() > 1 or new.cost_type <> 'material' then return new; end if;
  begin
    if not new.active then
      -- Removed items stop being suggested on the estimate screen. Restoring
      -- puts them back. The price book keeps the history.
      delete from material_prices
       where id = new.legacy_material_price_id or item_key = new.name_key;
      return new;
    end if;
    update material_prices
       set item_name = btrim(new.name), unit_label = new.unit, unit_price = new.unit_cost, updated_at = now()
     where id = new.legacy_material_price_id
    returning id into hit;
    if hit is null then
      insert into material_prices (item_name, unit_label, unit_price, updated_at)
      values (btrim(new.name), new.unit, new.unit_cost, now())
      on conflict (item_key) do update
        set unit_label = excluded.unit_label, unit_price = excluded.unit_price, updated_at = now()
      returning id into hit;
      update price_book_items set legacy_material_price_id = hit where id = new.id;
    end if;
  exception when others then
    raise warning 'old price list not updated: %', sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function trg_price_book_to_material_prices() from public, anon, authenticated;
drop trigger if exists price_book_to_material_prices on price_book_items;
create trigger price_book_to_material_prices after insert or update on price_book_items
  for each row execute function trg_price_book_to_material_prices();

commit;
