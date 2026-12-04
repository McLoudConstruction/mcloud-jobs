-- 220: General Conditions as a percentage plus a checklist, and the one screen
-- estimate on for everyone. Needs 207. Additive and safe to run more than once.
-- Rollback: rollback/supabase-migration-220-rollback.sql
begin;

alter table app_settings add column if not exists gc_percent numeric not null default 5 check (gc_percent >= 0 and gc_percent < 100);
alter table app_settings add column if not exists gc_minimum numeric(12,2) not null default 250 check (gc_minimum >= 0);
update app_settings set feature_estimate_builder = true where id = 1;

-- The standard items (staff only). 'percent' items are covered by the
-- percentage and only named. 'flat' items are charged on top at cost plus margin.
create table if not exists gc_items (
  key text primary key,
  label text not null,
  treatment text not null check (treatment in ('percent', 'flat')),
  unit_cost numeric(12,2) check (unit_cost >= 0),
  default_on boolean not null default true,
  sort_order int not null default 0
);
alter table gc_items enable row level security;
drop policy if exists "Admin full access to gc_items" on gc_items;
create policy "Admin full access to gc_items" on gc_items for all using (is_admin()) with check (is_admin());
insert into gc_items (key, label, treatment, unit_cost, default_on, sort_order) values
  ('mobilization', 'Mobilization', 'percent', null, true, 10),
  ('supervision', 'Supervision', 'percent', null, true, 20),
  ('site_protection', 'Site Protection', 'percent', null, true, 30),
  ('dust_containment', 'Dust Containment', 'percent', null, true, 40),
  ('consumables', 'Consumables', 'percent', null, true, 50),
  ('daily_cleanup', 'Daily Cleanup', 'percent', null, true, 60),
  ('final_clean', 'Final Clean', 'percent', null, true, 70),
  ('dumpster', 'Dumpster', 'flat', 500, true, 80),
  ('permits', 'Permits', 'flat', null, false, 90),
  ('portable_toilet', 'Portable Toilet', 'flat', null, false, 100),
  ('temporary_shower', 'Temporary Shower', 'flat', null, false, 110)
on conflict (key) do nothing;

-- The customer reads this row, so it holds prices only. Costs stay in estimate_gc.
alter table estimate_groups add column if not exists gc_config jsonb;
alter table estimate_gc add column if not exists method text;

-- Prices the general conditions row from what is currently picked (or, before
-- anything is picked, the recommended Choice and the preselected Options).
create or replace function _refresh_gc(target_job_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  g estimate_groups%rowtype;
  saved estimate_gc%rowtype;
  shown uuid;
  base numeric; base_cost numeric; extra numeric; extra_cost numeric; subtotal numeric;
  pct numeric; new_price numeric; pct_cost numeric; new_cost numeric;
begin
  select * into j from jobs where id = target_job_id;
  if not found or j.estimate_groups_submitted_at is not null or j.contract_finalized_at is not null then return; end if;
  select * into g from estimate_groups where job_id = target_job_id and is_general_conditions and gc_config is not null limit 1;
  if not found then return; end if;
  select * into saved from estimate_gc where job_id = target_job_id and choice_id is null and method = 'percent';
  if not found then return; end if;

  if j.estimate_mode = 'multi' then
    select id, price into shown, base from estimate_scope_options where job_id = target_job_id
    order by (id is not distinct from j.selected_scope_option_id) desc,
             (id is not distinct from j.recommended_scope_option_id) desc, sort_order limit 1;
    select projected_cost into base_cost from estimate_costs where record_type = 'scope_option' and record_id = shown;
  else
    select coalesce(j.estimate_base_price, contract_price) into base from job_financials where job_id = target_job_id;
    select coalesce(estimate_base_projected_cost, projected_cost) into base_cost from estimate_costs where record_type = 'job' and record_id = target_job_id;
  end if;
  select coalesce(sum(o.price), 0), coalesce(sum(c.projected_cost), 0) into extra, extra_cost
  from estimate_groups o
  left join estimate_costs c on c.record_type = 'estimate_group' and c.record_id = o.id
  where o.job_id = target_job_id and not o.is_general_conditions and o.included;

  subtotal := coalesce(base, 0) + extra;
  pct := coalesce((g.gc_config ->> 'percent')::numeric, 0);
  if subtotal > 0 then
    new_price := greatest(round(subtotal * pct / 100, 2), coalesce((g.gc_config ->> 'minimum')::numeric, 0))
      + coalesce((g.gc_config ->> 'flat_price')::numeric, 0);
    pct_cost := round((coalesce(base_cost, 0) + extra_cost) * pct / 100, 2);
    new_cost := pct_cost + coalesce(saved.cost, 0);
  else
    new_price := 0; pct_cost := 0; new_cost := 0;
  end if;

  update estimate_groups set price = new_price, projected_cost = new_cost where id = g.id;
  delete from job_estimate_items where job_id = target_job_id and group_id = g.id and merged_from_group_id is null;
  if subtotal <= 0 then return; end if;
  if pct_cost > 0 then
    insert into job_estimate_items (job_id, group_id, category, cost_type, description, quantity, unit_price, source, needs_price)
    values (target_job_id, g.id, 'labor', 'supervision', 'General Conditions, ' || trim_scale(pct) || '%', 1, pct_cost, 'manual', false);
  end if;
  insert into job_estimate_items (job_id, group_id, category, cost_type, description, quantity, unit_price, source, gc_rule_key, needs_price)
  select target_job_id, g.id, 'labor', 'subcontractor', l ->> 'label', coalesce((l ->> 'qty')::numeric, 1),
    (l ->> 'unit_cost')::numeric, 'manual', l ->> 'key', false
  from jsonb_array_elements(saved.lines) l
  where coalesce((l ->> 'on')::boolean, false) and l ->> 'treatment' = 'flat'
    and coalesce((l ->> 'qty')::numeric, 1) > 0 and coalesce((l ->> 'unit_cost')::numeric, 0) > 0;
end;
$$;
revoke all on function _refresh_gc(uuid) from public, anon, authenticated;

-- Saves the percentage, minimum and checklist for one estimate.
create or replace function save_estimate_gc_percent(
  target_job_id uuid, percent_in numeric, minimum_in numeric, margin_in numeric, lines_in jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  gc_group uuid;
  flat_cost numeric; flat_price numeric; missing boolean;
  names jsonb;
begin
  if not coalesce(is_admin(), false) then raise exception 'Not authorized'; end if;
  select * into j from jobs where id = target_job_id for update;
  if not found then raise exception 'Project not found'; end if;
  if j.estimate_groups_submitted_at is not null or j.contract_finalized_at is not null then
    raise exception 'This estimate is locked';
  end if;
  if percent_in is null or percent_in < 0 or percent_in >= 100 then raise exception 'Enter a percentage from 0 to 99'; end if;
  if coalesce(minimum_in, 0) < 0 then raise exception 'The minimum cannot be negative'; end if;
  if margin_in is null or margin_in < 0 or margin_in >= 100 then raise exception 'Enter a margin from 0 to 99'; end if;

  select coalesce(sum(round(coalesce((l ->> 'qty')::numeric, 1) * coalesce((l ->> 'unit_cost')::numeric, 0), 2)), 0),
         coalesce(bool_or(coalesce((l ->> 'qty')::numeric, 1) > 0 and coalesce((l ->> 'unit_cost')::numeric, 0) <= 0), false)
  into flat_cost, missing
  from jsonb_array_elements(coalesce(lines_in, '[]'::jsonb)) l
  where coalesce((l ->> 'on')::boolean, false) and l ->> 'treatment' = 'flat';
  flat_price := round(flat_cost / (1 - margin_in / 100), 2);

  select coalesce(jsonb_agg(jsonb_build_object('id', 'gc-' || (l ->> 'key'), 'text', l ->> 'label') order by n), '[]'::jsonb)
  into names
  from jsonb_array_elements(coalesce(lines_in, '[]'::jsonb)) with ordinality as t(l, n)
  where coalesce((l ->> 'on')::boolean, false) and btrim(coalesce(l ->> 'label', '')) <> ''
    and (l ->> 'treatment' <> 'flat' or coalesce((l ->> 'qty')::numeric, 1) > 0);

  select id into gc_group from estimate_groups where job_id = target_job_id and is_general_conditions limit 1;
  if gc_group is null then
    insert into estimate_groups (job_id, kind, label, is_general_conditions, sort_order, scope_items)
    values (target_job_id, 'alternate', 'General Conditions', true, 999, '[]'::jsonb)
    returning id into gc_group;
  end if;

  -- Replaces any work day checklist from 207.
  delete from estimate_gc where job_id = target_job_id;
  update estimate_scope_options set gc_price = null, gc_description = null, gc_scope_items = null where job_id = target_job_id;
  insert into estimate_gc (job_id, choice_id, method, lines, cost, price, description, scope_items)
  values (target_job_id, null, 'percent', coalesce(lines_in, '[]'::jsonb), flat_cost,
    case when missing then null else flat_price end, '', names);
  update estimate_groups
  set label = 'General Conditions', description = '', scope_items = names, estimate_margin_percent = margin_in,
      gc_config = jsonb_build_object('percent', percent_in, 'minimum', coalesce(minimum_in, 0), 'flat_price', flat_price)
  where id = gc_group;
  perform _refresh_gc(target_job_id);
end;
$$;
revoke all on function save_estimate_gc_percent(uuid, numeric, numeric, numeric, jsonb) from public, anon;
grant execute on function save_estimate_gc_percent(uuid, numeric, numeric, numeric, jsonb) to authenticated;

-- Keeps the stored figure current when anything it is figured on changes.
create or replace function trg_refresh_gc()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  if pg_trigger_depth() > 4 then return null; end if;
  if tg_table_name = 'estimate_groups' and coalesce((r ->> 'is_general_conditions')::boolean, false) then return null; end if;
  if tg_table_name = 'estimate_costs' and r ->> 'record_type' = 'estimate_group'
     and exists (select 1 from estimate_groups where id = (r ->> 'record_id')::uuid and is_general_conditions) then return null; end if;
  perform _refresh_gc(case when tg_table_name = 'jobs' then (r ->> 'id')::uuid else (r ->> 'job_id')::uuid end);
  return null;
end;
$$;
revoke all on function trg_refresh_gc() from public, anon, authenticated;
drop trigger if exists zz_gc_percent on estimate_groups;
create trigger zz_gc_percent after insert or delete or update of price, included on estimate_groups
  for each row execute function trg_refresh_gc();
drop trigger if exists zz_gc_percent on estimate_scope_options;
create trigger zz_gc_percent after insert or delete or update of price, sort_order on estimate_scope_options
  for each row execute function trg_refresh_gc();
drop trigger if exists zz_gc_percent on job_financials;
create trigger zz_gc_percent after insert or update of contract_price on job_financials
  for each row execute function trg_refresh_gc();
drop trigger if exists zz_gc_percent on jobs;
create trigger zz_gc_percent after update of selected_scope_option_id, recommended_scope_option_id, estimate_mode, estimate_groups_submitted_at, estimate_base_price on jobs
  for each row execute function trg_refresh_gc();
drop trigger if exists zz_gc_percent on estimate_costs;
create trigger zz_gc_percent after insert or update of projected_cost on estimate_costs
  for each row execute function trg_refresh_gc();

create or replace function clear_estimate_gc(target_job_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_admin(), false) then raise exception 'Not authorized'; end if;
  if exists (select 1 from jobs where id = target_job_id
             and (estimate_groups_submitted_at is not null or contract_finalized_at is not null)) then
    raise exception 'This estimate is locked';
  end if;
  delete from estimate_gc where job_id = target_job_id;
  update estimate_groups set gc_config = null where job_id = target_job_id and is_general_conditions;
  update estimate_scope_options set gc_price = null, gc_description = null, gc_scope_items = null where job_id = target_job_id;
end;
$$;

-- Same as 182, with one added step before the picks are summed.
create or replace function submit_estimate_groups(target_job_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  job_mode text;
  picked_option_id uuid;
  already_locked timestamptz;
  base_scope jsonb;
  base_price numeric;
  base_cost numeric;
  addl_items jsonb;
  addl_price numeric;
  addl_cost numeric;
begin
  if not has_job_portal_access(target_job_id) then
    raise exception 'Not authorized';
  end if;

  select estimate_mode, selected_scope_option_id, estimate_groups_submitted_at
  into job_mode, picked_option_id, already_locked
  from jobs where id = target_job_id
  for update;

  if already_locked is not null then
    raise exception 'Your selections have already been submitted';
  end if;

  if job_mode = 'multi' and picked_option_id is null then
    raise exception 'Please pick one of the Choices before submitting';
  end if;

  update jobs
  set estimate_base_scope_items = coalesce(estimate_base_scope_items, scope_items),
      estimate_base_price = coalesce(estimate_base_price, (select contract_price from job_financials where job_id = target_job_id))
  where id = target_job_id;

  -- The base budget is remembered once, so Unlock can put it back.
  select estimate_base_projected_cost into base_cost
  from estimate_costs where record_type = 'job' and record_id = target_job_id;
  if base_cost is null then
    select projected_cost into base_cost
    from estimate_costs where record_type = 'job' and record_id = target_job_id;
    if base_cost is not null then
      update estimate_costs set estimate_base_projected_cost = base_cost
      where record_type = 'job' and record_id = target_job_id;
    end if;
  end if;

  if job_mode = 'multi' then
    select scope_items, coalesce(price, 0) into base_scope, base_price
    from estimate_scope_options where id = picked_option_id and job_id = target_job_id;
    if not found then
      raise exception 'That choice is no longer on this estimate. Please pick again';
    end if;
  else
    select estimate_base_scope_items, coalesce(estimate_base_price, 0)
    into base_scope, base_price
    from jobs where id = target_job_id;
  end if;

  -- Percentage general conditions are priced on exactly what was picked.
  perform _refresh_gc(target_job_id);

  select coalesce(sum(g.price), 0), coalesce(sum(c.projected_cost), 0)
  into addl_price, addl_cost
  from estimate_groups g
  left join estimate_costs c on c.record_type = 'estimate_group' and c.record_id = g.id
  where g.job_id = target_job_id and g.included = true;

  select coalesce(jsonb_agg(line order by grp_order, grp_id, item_order), '[]'::jsonb)
  into addl_items
  from (
    select eg.sort_order as grp_order, eg.id as grp_id, coalesce(item.ord, 0) as item_order,
      case
        when item.val is null then jsonb_build_object('text', '[' || eg.label || ']', 'group_id', eg.id)
        else item.val || jsonb_build_object('text', '[' || eg.label || '] ' || coalesce(item.val ->> 'text', ''), 'group_id', eg.id)
      end as line
    from estimate_groups eg
    left join lateral jsonb_array_elements(eg.scope_items) with ordinality as item(val, ord) on true
    where eg.job_id = target_job_id and eg.included = true
  ) lines;

  update jobs
  set scope_items = coalesce(base_scope, '[]'::jsonb) || addl_items,
      estimate_groups_submitted_at = now()
  where id = target_job_id;

  update job_financials
  set contract_price = base_price + addl_price
  where job_id = target_job_id;

  if addl_cost > 0 then
    if job_mode = 'multi' then
      select coalesce(
        (select projected_cost from estimate_costs where record_type = 'scope_option' and record_id = picked_option_id),
        (select projected_cost from estimate_costs where record_type = 'job' and record_id = target_job_id)
      ) into base_cost;
    else
      select estimate_base_projected_cost into base_cost
      from estimate_costs where record_type = 'job' and record_id = target_job_id;
    end if;
    update jobs set projected_cost = coalesce(base_cost, 0) + addl_cost where id = target_job_id;
  end if;

  delete from job_scope_actions where job_id = target_job_id and merged_from_group_id is not null;
  delete from job_estimate_items where job_id = target_job_id and merged_from_group_id is not null;

  insert into job_scope_actions (job_id, description, trade, unit_label, quantity, area, merged_from_group_id)
  select a.job_id, a.description, a.trade, a.unit_label, a.quantity, a.area, a.group_id
  from estimate_group_actions a
  join estimate_groups g on g.id = a.group_id
  where a.job_id = target_job_id and g.included = true;

  insert into job_estimate_items (job_id, category, cost_type, description, quantity, unit_label, unit_price, source, buffer_note, image_url, image_storage_path, image_source, merged_from_group_id)
  select i.job_id, i.category, i.cost_type, i.description, i.quantity, i.unit_label, i.unit_price, i.source, i.buffer_note, i.image_url, i.image_storage_path, i.image_source, i.group_id
  from job_estimate_items i
  join estimate_groups g on g.id = i.group_id
  where i.job_id = target_job_id and g.included = true;
end;
$$;

grant execute on function submit_estimate_groups(uuid) to authenticated;

commit;
