-- 207: faster estimating. Price book items remember the customer wording, job
-- kits arrive with cost lines, and general conditions come from a checklist
-- that can differ by Choice. Needs 195. Additive and safe to run more than once.
-- No prices are seeded. Rollback: rollback/supabase-migration-207-rollback.sql
begin;

-- ─── 1. Wording on price book items ────────────────────────────────────
alter table price_book_items add column if not exists scope_text text;
alter table price_book_items add column if not exists scope_detail text;
alter table price_book_items add column if not exists change_type text;
alter table price_book_items add column if not exists swatch_label text;
alter table price_book_items add column if not exists compare_key text;

-- ─── 2. Cost lines that still need a cost ──────────────────────────────
alter table job_estimate_items add column if not exists needs_price boolean default false;
alter table job_estimate_items add column if not exists gc_rule_key text;

-- Typing a cost clears the flag. If the price book item had no cost yet it
-- learns this one. A cost already in the book is never overwritten here.
create or replace function trg_estimate_item_priced()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.needs_price and coalesce(new.unit_price, 0) > 0 then
    new.needs_price := false;
    if new.price_book_item_id is not null then
      update price_book_items set unit_cost = new.unit_price
      where id = new.price_book_item_id and unit_cost = 0;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function trg_estimate_item_priced() from public, anon, authenticated;
drop trigger if exists estimate_item_priced on job_estimate_items;
create trigger estimate_item_priced before insert or update of unit_price, needs_price on job_estimate_items
  for each row execute function trg_estimate_item_priced();

-- ─── 3. Cost lines carried by a job kit (staff only) ───────────────────
create table if not exists kit_cost_lines (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references assembly_templates(id) on delete cascade,
  part_kind text not null default 'base' check (part_kind in ('base', 'all_choices', 'choice', 'option')),
  part_label text,
  price_book_item_id uuid not null references price_book_items(id) on delete cascade,
  quantity numeric not null default 1 check (quantity >= 0),
  qty_basis text not null default 'fixed' check (qty_basis in ('fixed', 'floor_sf', 'shower_floor_sf', 'wall_sf')),
  sort_order int not null default 0
);
create index if not exists kit_cost_lines_template_idx on kit_cost_lines (template_id, sort_order);
alter table kit_cost_lines enable row level security;
drop policy if exists "Admin full access to kit_cost_lines" on kit_cost_lines;
create policy "Admin full access to kit_cost_lines" on kit_cost_lines for all using (is_admin()) with check (is_admin());

-- ─── 4. General conditions rules (staff only) ──────────────────────────
create table if not exists gc_rules (
  key text primary key,
  label text not null,
  customer_phrase text,
  basis text not null default 'per_job' check (basis in ('per_job', 'per_day', 'per_week', 'per_days')),
  quantity numeric not null default 1 check (quantity >= 0),
  every_days int check (every_days > 0),
  unit text,
  rate numeric(12,2) check (rate >= 0),
  city text,
  default_on boolean not null default true,
  active boolean not null default true,
  sort_order int not null default 0
);
alter table gc_rules enable row level security;
drop policy if exists "Admin full access to gc_rules" on gc_rules;
create policy "Admin full access to gc_rules" on gc_rules for all using (is_admin()) with check (is_admin());

insert into gc_rules (key, label, customer_phrase, basis, quantity, every_days, unit, default_on, sort_order) values
  ('dumpster', 'Dumpster', 'dumpsters', 'per_days', 1, 10, 'haul', true, 10),
  ('permit', 'Building and plumbing permit', 'permits', 'per_job', 1, null, 'ea', true, 20),
  ('supervision', 'Supervision', 'daily supervision', 'per_day', 1, null, 'h', true, 30),
  ('protection', 'Floor and doorway protection', 'protecting your floors and doorways', 'per_job', 1, null, 'ea', true, 40),
  ('final_clean', 'Final clean', 'a final clean', 'per_job', 1, null, 'ea', true, 50),
  ('mobilization', 'Mobilization and small tools', 'setup and equipment', 'per_week', 1, null, 'wk', true, 60),
  ('portable_toilet', 'Portable toilet', 'a portable toilet', 'per_week', 1, null, 'wk', false, 70),
  ('temporary_shower', 'Temporary shower', 'a temporary shower', 'per_week', 1, null, 'wk', false, 80)
on conflict (key) do nothing;

-- ─── 5. The checklist saved on an estimate ─────────────────────────────
-- Customers can read a Choice, so only the price and wording go there. Costs
-- and quantities stay in estimate_gc.
alter table estimate_scope_options add column if not exists gc_price numeric(12,2);
alter table estimate_scope_options add column if not exists gc_description text;
alter table estimate_scope_options add column if not exists gc_scope_items jsonb;

create table if not exists estimate_gc (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  choice_id uuid references estimate_scope_options(id) on delete cascade,
  work_days numeric,
  lines jsonb not null default '[]'::jsonb,
  cost numeric(12,2) not null default 0,
  price numeric(12,2),
  description text,
  scope_items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create unique index if not exists estimate_gc_target_idx
  on estimate_gc (job_id, coalesce(choice_id, '00000000-0000-0000-0000-000000000000'::uuid));
alter table estimate_gc enable row level security;
drop policy if exists "Admin full access to estimate_gc" on estimate_gc;
create policy "Admin full access to estimate_gc" on estimate_gc for all using (is_admin()) with check (is_admin());

-- Copies one saved checklist onto the single general conditions row, which is
-- what submitting, signing, budgets and the older screens already read.
create or replace function _mirror_gc(target_job_id uuid, target_choice_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  saved estimate_gc%rowtype;
  gc_group uuid;
begin
  if exists (select 1 from jobs where id = target_job_id
             and (estimate_groups_submitted_at is not null or contract_finalized_at is not null)) then
    return;
  end if;
  select * into saved from estimate_gc
  where job_id = target_job_id and choice_id is not distinct from target_choice_id;
  if not found then return; end if;
  select id into gc_group from estimate_groups where job_id = target_job_id and is_general_conditions limit 1;
  if gc_group is null then return; end if;
  update estimate_groups
  set price = saved.price, description = saved.description, scope_items = saved.scope_items, projected_cost = saved.cost
  where id = gc_group;
  delete from job_estimate_items where job_id = target_job_id and group_id = gc_group and merged_from_group_id is null;
  insert into job_estimate_items (job_id, group_id, category, cost_type, description, quantity, unit_label, unit_price, source, gc_rule_key, needs_price)
  select target_job_id, gc_group, 'labor',
    case when l ->> 'key' = 'supervision' then 'supervision' else 'subcontractor' end,
    l ->> 'label', coalesce((l ->> 'qty')::numeric, 0), null, coalesce((l ->> 'unit_cost')::numeric, 0), 'manual',
    coalesce(l ->> 'key', 'custom'), false
  from jsonb_array_elements(saved.lines) l
  where coalesce((l ->> 'on')::boolean, false) and coalesce((l ->> 'qty')::numeric, 0) > 0;
end;
$$;
revoke all on function _mirror_gc(uuid, uuid) from public, anon, authenticated;

create or replace function save_estimate_gc(
  target_job_id uuid, target_choice_id uuid, work_days_in numeric, lines_in jsonb,
  cost_in numeric, price_in numeric, description_in text, scope_items_in jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  shown uuid;
begin
  if not coalesce(is_admin(), false) then raise exception 'Not authorized'; end if;
  select * into j from jobs where id = target_job_id for update;
  if not found then raise exception 'Project not found'; end if;
  if j.estimate_groups_submitted_at is not null or j.contract_finalized_at is not null then
    raise exception 'This estimate is locked';
  end if;
  if target_choice_id is not null and not exists
     (select 1 from estimate_scope_options where id = target_choice_id and job_id = target_job_id) then
    raise exception 'That Choice is not on this estimate';
  end if;
  if not exists (select 1 from estimate_groups where job_id = target_job_id and is_general_conditions) then
    insert into estimate_groups (job_id, kind, label, is_general_conditions, sort_order, scope_items)
    values (target_job_id, 'alternate', 'General conditions', true, 999, '[]'::jsonb);
  end if;
  delete from estimate_gc where job_id = target_job_id
    and ((target_choice_id is null and choice_id is not null) or (target_choice_id is not null and choice_id is null));
  update estimate_gc set work_days = work_days_in, lines = coalesce(lines_in, '[]'::jsonb), cost = coalesce(cost_in, 0),
    price = price_in, description = description_in, scope_items = coalesce(scope_items_in, '[]'::jsonb), updated_at = now()
  where job_id = target_job_id and choice_id is not distinct from target_choice_id;
  if not found then
    insert into estimate_gc (job_id, choice_id, work_days, lines, cost, price, description, scope_items)
    values (target_job_id, target_choice_id, work_days_in, coalesce(lines_in, '[]'::jsonb), coalesce(cost_in, 0), price_in, description_in, coalesce(scope_items_in, '[]'::jsonb));
  end if;
  if target_choice_id is null then
    perform _mirror_gc(target_job_id, null);
    return;
  end if;
  update estimate_scope_options
  set gc_price = price_in, gc_description = description_in, gc_scope_items = coalesce(scope_items_in, '[]'::jsonb),
      duration_days = coalesce(work_days_in, duration_days)
  where id = target_choice_id;
  select id into shown from estimate_scope_options where job_id = target_job_id
  order by (id is not distinct from j.selected_scope_option_id) desc,
           (id is not distinct from j.recommended_scope_option_id) desc, sort_order limit 1;
  perform _mirror_gc(target_job_id, shown);
end;
$$;
revoke all on function save_estimate_gc(uuid, uuid, numeric, jsonb, numeric, numeric, text, jsonb) from public, anon;
grant execute on function save_estimate_gc(uuid, uuid, numeric, jsonb, numeric, numeric, text, jsonb) to authenticated;

-- Back to one general conditions charge for the whole estimate.
create or replace function clear_estimate_gc(target_job_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_admin(), false) then raise exception 'Not authorized'; end if;
  if exists (select 1 from jobs where id = target_job_id
             and (estimate_groups_submitted_at is not null or contract_finalized_at is not null)) then
    raise exception 'This estimate is locked';
  end if;
  delete from estimate_gc where job_id = target_job_id;
  update estimate_scope_options set gc_price = null, gc_description = null, gc_scope_items = null where job_id = target_job_id;
end;
$$;
revoke all on function clear_estimate_gc(uuid) from public, anon;
grant execute on function clear_estimate_gc(uuid) to authenticated;

-- When a Choice is picked, its general conditions become the ones charged.
-- A Choice with none, on an estimate that prices them by Choice, cannot be
-- picked: that would charge another Choice's figure or nothing.
create or replace function trg_choice_gc()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  shown uuid;
begin
  if not exists (select 1 from estimate_scope_options where job_id = new.id and gc_price is not null) then
    return null;
  end if;
  if new.selected_scope_option_id is distinct from old.selected_scope_option_id and new.selected_scope_option_id is not null
     and exists (select 1 from estimate_scope_options where id = new.selected_scope_option_id and gc_price is null) then
    raise exception 'This Choice is not fully priced yet. Please contact us';
  end if;
  shown := coalesce(new.selected_scope_option_id, new.recommended_scope_option_id);
  if shown is not null then perform _mirror_gc(new.id, shown); end if;
  return null;
end;
$$;
revoke all on function trg_choice_gc() from public, anon, authenticated;
drop trigger if exists zz_choice_gc on jobs;
create trigger zz_choice_gc after update of selected_scope_option_id, recommended_scope_option_id on jobs
  for each row execute function trg_choice_gc();

-- ─── 6. Nothing half priced is sent ────────────────────────────────────
create or replace function trg_no_unpriced_send()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.proposal_sent_at is null or old.proposal_sent_at is not null or new.estimate_groups_submitted_at is not null then
    return new;
  end if;
  if exists (select 1 from job_estimate_items where job_id = new.id and needs_price and merged_from_group_id is null) then
    raise exception 'Some cost lines still need a cost';
  end if;
  if exists (select 1 from estimate_gc where job_id = new.id and price is null) then
    raise exception 'General conditions still need a cost';
  end if;
  if exists (select 1 from estimate_scope_options where job_id = new.id and gc_price is not null)
     and exists (select 1 from estimate_scope_options where job_id = new.id and gc_price is null) then
    raise exception 'Every Choice needs its general conditions';
  end if;
  return new;
end;
$$;
revoke all on function trg_no_unpriced_send() from public, anon, authenticated;
drop trigger if exists no_unpriced_send on jobs;
create trigger no_unpriced_send before update of proposal_sent_at on jobs
  for each row execute function trg_no_unpriced_send();

-- ─── 7. A first bath kit: wording written, costs left for the owner ─────
-- Items are added to the price book with no cost. An item that already exists by
-- the same name and type is used as it is.
do $kit207$
declare kit_id uuid;
begin
  if exists (select 1 from assembly_templates where is_starter and label = 'Bath: curbless tile or acrylic shower') then return; end if;

  create temp table seed207 (name text, cost_type text, unit text, scope_text text, scope_detail text, change_type text, swatch_label text, compare_key text) on commit drop;
  insert into seed207 values
    ('Shower wall tile', 'material', 'sq ft', null, null, null, null, null),
    ('Shower floor tile', 'material', 'sq ft', null, null, null, null, null),
    ('Bathroom floor tile, slip resistant', 'material', 'sq ft', 'Slip resistant tile floor', 'Slip resistant tile across the bathroom floor, with underlayment.', 'slip_floor', 'Floor tile', 'flooring'),
    ('Waterproofing membrane', 'material', 'sq ft', null, null, null, null, null),
    ('Tile setting materials', 'material', 'sq ft', null, null, null, null, null),
    ('Curbless shower pan system', 'material', 'ea', 'Curbless shower floor', 'Zero threshold shower floor, sloped to drain.', 'curbless_shower', null, 'shower'),
    ('Linear drain', 'material', 'ea', 'Linear drain', 'Linear drain in a stainless finish.', null, 'Drain finish', 'drain'),
    ('Acrylic shower base, low profile', 'material', 'ea', 'Low profile shower base', 'Low threshold acrylic shower base.', 'low_threshold_shower', null, 'shower'),
    ('Acrylic wall panel set', 'material', 'ea', 'Acrylic shower walls', 'Seamless wall panels that are easy to wipe clean.', null, 'Wall finish', 'walls'),
    ('Shower glass panel', 'material', 'ea', 'Shower glass', 'Fixed glass panel at the shower.', null, null, 'glass'),
    ('Shower valve and trim', 'material', 'ea', 'New shower valve and trim', 'Pressure balancing shower valve with matching trim.', null, 'Fixture finish', 'valve'),
    ('Handheld shower on slide bar', 'material', 'ea', 'Handheld shower on a slide bar', 'Adjustable height handheld shower.', null, null, 'handheld'),
    ('Grab bar', 'material', 'ea', 'Grab bars with blocking', 'Grab bars anchored into solid blocking.', 'grab_bars', null, 'safety'),
    ('Shower niche', 'material', 'ea', 'Recessed shower niche', 'A recessed shelf built into the shower wall.', null, null, 'niche'),
    ('Shower seat', 'material', 'ea', 'Shower seat', 'A seat in the shower.', 'shower_seat', null, 'seat'),
    ('Comfort height toilet', 'material', 'ea', 'Comfort height toilet', 'New comfort height toilet at the existing rough in.', 'comfort_toilet', null, 'toilet'),
    ('Vanity with top', 'material', 'ea', 'New vanity and top', 'New vanity cabinet and top.', null, 'Vanity finish', 'vanity'),
    ('Lever handle faucet', 'material', 'ea', 'Lever handle faucet', 'Faucet with an easy to use lever handle.', 'lever_hardware', null, 'faucet'),
    ('Exhaust fan', 'material', 'ea', 'New exhaust fan', 'Replace the bathroom exhaust fan.', null, null, 'fan'),
    ('Heated floor mat and thermostat', 'material', 'sq ft', 'Heated floor', 'Electric floor warming under the new tile, with a thermostat.', null, null, 'heat'),
    ('Bathroom demolition and haul off', 'subcontractor', 'job', null, null, null, null, null),
    ('Bathroom plumbing', 'subcontractor', 'job', null, null, null, null, null),
    ('Bathroom carpentry and blocking', 'subcontractor', 'job', null, null, null, null, null),
    ('Bathroom tile installation', 'subcontractor', 'job', null, null, null, null, null),
    ('Acrylic shower installation', 'subcontractor', 'job', null, null, null, null, null),
    ('Bathroom floor tile installation', 'subcontractor', 'job', null, null, null, null, null),
    ('Bathroom electrical', 'subcontractor', 'job', null, null, null, null, null),
    ('Bathroom paint and finish', 'subcontractor', 'job', null, null, null, null, null),
    ('Heated floor electrical hookup', 'subcontractor', 'job', null, null, null, null, null);

  insert into price_book_items (name, cost_type, unit, unit_cost)
  select name, cost_type, unit, 0 from seed207
  on conflict (cost_type, name_key) do nothing;

  update price_book_items p
  set scope_text = s.scope_text, scope_detail = s.scope_detail, change_type = s.change_type, swatch_label = s.swatch_label, compare_key = s.compare_key
  from seed207 s
  where p.cost_type = s.cost_type and p.name_key = lower(btrim(s.name)) and p.scope_text is null and s.scope_text is not null;

  insert into assembly_templates (category, tier, label, description, sort_order, is_starter, timeline, recommendation_snippet, choice_pack, option_pack)
  values ('aging_in_place_bath', null, 'Bath: curbless tile or acrylic shower', 'Priced from the price book. Asks for the room and shower size.', 90, true,
    '[{"label":"Start","detail":"Protection, demolition and rough work"},{"label":"Middle","detail":"Waterproofing, shower and flooring"},{"label":"Finish","detail":"Fixtures, paint and walkthrough"}]'::jsonb,
    '{client_first_name}, we recommend Choice A. With no curb to step over, it is the easier shower to use now and in the years ahead.',
    '[{"label":"Choice A: Curbless tile shower","description":"A zero threshold shower with tiled walls and a linear drain.","recommended":true,"duration_days":15,"scope_items":[{"text":"Protection and demolition","detail":"Protect the path to the bathroom, remove the existing tub or shower, toilet, vanity and flooring, and haul off debris.","compare_key":"demo","note":"Hidden damage is reviewed with you before any added work."},{"text":"Curbless tile shower","detail":"Zero threshold shower with a linear drain, full waterproofing and tiled walls and floor.","compare_key":"shower","change_type":"curbless_shower","swatch_label":"Shower tile","note":"Drain location is confirmed on site."},{"text":"Shower valve, trim and handheld shower","detail":"New shower valve and trim with a handheld shower on a slide bar.","compare_key":"valve","swatch_label":"Fixture finish"},{"text":"Grab bars with blocking","detail":"Three grab bars anchored into solid blocking.","compare_key":"safety","change_type":"grab_bars","note":"Locations are set with you before install."},{"text":"Comfort height toilet","detail":"New comfort height toilet at the existing rough in.","compare_key":"toilet","change_type":"comfort_toilet"},{"text":"Vanity, top and lever faucet","detail":"New vanity cabinet, top and lever handle faucet.","compare_key":"vanity","change_type":"lever_hardware","swatch_label":"Vanity finish"},{"text":"Slip resistant tile floor","detail":"Slip resistant tile across the bathroom floor, with underlayment.","compare_key":"flooring","change_type":"slip_floor","swatch_label":"Floor tile"},{"text":"Exhaust fan, paint and close out","detail":"New exhaust fan, paint, punch list and final cleaning.","compare_key":"closeout"}]},{"label":"Choice B: Low threshold acrylic shower","description":"A low threshold shower with seamless panels, finished sooner.","duration_days":7,"scope_items":[{"text":"Protection and demolition","detail":"Protect the path to the bathroom, remove the existing tub or shower, toilet, vanity and flooring, and haul off debris.","compare_key":"demo","note":"Hidden damage is reviewed with you before any added work."},{"text":"Low threshold acrylic shower","detail":"Low profile acrylic base with seamless wall panels.","compare_key":"shower","change_type":"low_threshold_shower","swatch_label":"Wall finish"},{"text":"Shower valve, trim and handheld shower","detail":"New shower valve and trim with a handheld shower on a slide bar.","compare_key":"valve","swatch_label":"Fixture finish"},{"text":"Grab bars with blocking","detail":"Three grab bars anchored into solid blocking.","compare_key":"safety","change_type":"grab_bars","note":"Locations are set with you before install."},{"text":"Comfort height toilet","detail":"New comfort height toilet at the existing rough in.","compare_key":"toilet","change_type":"comfort_toilet"},{"text":"Vanity, top and lever faucet","detail":"New vanity cabinet, top and lever handle faucet.","compare_key":"vanity","change_type":"lever_hardware","swatch_label":"Vanity finish"},{"text":"Slip resistant tile floor","detail":"Slip resistant tile across the bathroom floor, with underlayment.","compare_key":"flooring","change_type":"slip_floor","swatch_label":"Floor tile"},{"text":"Exhaust fan, paint and close out","detail":"New exhaust fan, paint, punch list and final cleaning.","compare_key":"closeout"}]}]'::jsonb,
    '[{"label":"Heated floor","description":"Electric floor warming under the new tile.","duration_days":1,"scope_items":[{"text":"Heated floor","detail":"Electric floor warming under the new tile, with a thermostat.","compare_key":"heat"}]}]'::jsonb)
  returning id into kit_id;

  insert into kit_cost_lines (template_id, price_book_item_id, part_kind, part_label, quantity, qty_basis, sort_order)
  select kit_id, p.id, c.part_kind, c.part_label, c.quantity, c.qty_basis, c.sort_order
  from (values
      ('Bathroom demolition and haul off', 'all_choices', null, 1, 'fixed', 0),
      ('Bathroom plumbing', 'all_choices', null, 1, 'fixed', 10),
      ('Bathroom carpentry and blocking', 'all_choices', null, 1, 'fixed', 20),
      ('Bathroom electrical', 'all_choices', null, 1, 'fixed', 30),
      ('Bathroom paint and finish', 'all_choices', null, 1, 'fixed', 40),
      ('Shower valve and trim', 'all_choices', null, 1, 'fixed', 50),
      ('Handheld shower on slide bar', 'all_choices', null, 1, 'fixed', 60),
      ('Grab bar', 'all_choices', null, 3, 'fixed', 70),
      ('Comfort height toilet', 'all_choices', null, 1, 'fixed', 80),
      ('Vanity with top', 'all_choices', null, 1, 'fixed', 90),
      ('Lever handle faucet', 'all_choices', null, 1, 'fixed', 100),
      ('Exhaust fan', 'all_choices', null, 1, 'fixed', 110),
      ('Bathroom floor tile, slip resistant', 'all_choices', null, 1.1, 'floor_sf', 120),
      ('Bathroom floor tile installation', 'all_choices', null, 1, 'fixed', 130),
      ('Curbless shower pan system', 'choice', 'Choice A: Curbless tile shower', 1, 'fixed', 140),
      ('Linear drain', 'choice', 'Choice A: Curbless tile shower', 1, 'fixed', 150),
      ('Waterproofing membrane', 'choice', 'Choice A: Curbless tile shower', 1.1, 'wall_sf', 160),
      ('Waterproofing membrane', 'choice', 'Choice A: Curbless tile shower', 1.1, 'shower_floor_sf', 170),
      ('Shower wall tile', 'choice', 'Choice A: Curbless tile shower', 1.1, 'wall_sf', 180),
      ('Shower floor tile', 'choice', 'Choice A: Curbless tile shower', 1.1, 'shower_floor_sf', 190),
      ('Tile setting materials', 'choice', 'Choice A: Curbless tile shower', 1, 'wall_sf', 200),
      ('Bathroom tile installation', 'choice', 'Choice A: Curbless tile shower', 1, 'fixed', 210),
      ('Acrylic shower base, low profile', 'choice', 'Choice B: Low threshold acrylic shower', 1, 'fixed', 220),
      ('Acrylic wall panel set', 'choice', 'Choice B: Low threshold acrylic shower', 1, 'fixed', 230),
      ('Acrylic shower installation', 'choice', 'Choice B: Low threshold acrylic shower', 1, 'fixed', 240),
      ('Heated floor mat and thermostat', 'option', 'Heated floor', 1, 'floor_sf', 250),
      ('Heated floor electrical hookup', 'option', 'Heated floor', 1, 'fixed', 260)
  ) as c(name, part_kind, part_label, quantity, qty_basis, sort_order)
  join seed207 s on s.name = c.name
  join price_book_items p on p.cost_type = s.cost_type and p.name_key = lower(btrim(s.name));
end $kit207$;

commit;
