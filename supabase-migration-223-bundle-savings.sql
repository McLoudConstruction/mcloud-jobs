-- 223: bundle savings on estimates with multiple scopes. A bundle applies when
-- every one of its scopes is picked. Safe to run more than once.
-- Rollback: rollback/supabase-migration-223-rollback.sql
begin;

create table if not exists estimate_bundles (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  label text not null default 'Bundle savings',
  scope_ids uuid[] not null default '{}',
  -- Empty means any Choice. Otherwise a listed scope counts only with these.
  choice_ids uuid[] not null default '{}',
  kind text not null default 'amount' check (kind in ('amount', 'percent')),
  value numeric(12,2) not null default 0 check (value >= 0 and (kind <> 'percent' or value <= 100)),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists estimate_bundles_job_idx on estimate_bundles (job_id, sort_order);
alter table estimate_bundles enable row level security;
drop policy if exists "Admin full access to estimate_bundles" on estimate_bundles;
create policy "Admin full access to estimate_bundles" on estimate_bundles for all using (is_admin()) with check (is_admin());
drop policy if exists "Customers can view bundles on their own jobs" on estimate_bundles;
create policy "Customers can view bundles on their own jobs" on estimate_bundles for select using (has_job_portal_access(job_id));

-- What was taken off when the customer submitted: [{ id, label, amount }].
alter table jobs add column if not exists estimate_savings jsonb;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'estimate_bundles') then
    alter publication supabase_realtime add table estimate_bundles;
  end if;
end $$;

-- A bundle never quietly widens: deleting a scope or a Choice it names removes it.
create or replace function trg_drop_stale_bundles()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'estimate_scopes' then
    delete from estimate_bundles where job_id = old.job_id and old.id = any(scope_ids);
  else
    delete from estimate_bundles where job_id = old.job_id and old.id = any(choice_ids);
  end if;
  return old;
end;
$$;
revoke all on function trg_drop_stale_bundles() from public, anon, authenticated;
drop trigger if exists drop_stale_bundles on estimate_scopes;
create trigger drop_stale_bundles after delete on estimate_scopes for each row execute function trg_drop_stale_bundles();
drop trigger if exists drop_stale_bundles on estimate_groups;
create trigger drop_stale_bundles after delete on estimate_groups for each row execute function trg_drop_stale_bundles();

-- The savings for what is picked now. Matches lib/estimateBundles.js.
create or replace function _bundle_savings(target_job_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  b record;
  ids uuid[];
  base numeric;
  amount numeric;
  remaining numeric;
  result jsonb := '[]'::jsonb;
begin
  select coalesce(sum(price), 0) into remaining
  from estimate_groups where job_id = target_job_id and role = 'choice' and included;
  for b in select * from estimate_bundles where job_id = target_job_id order by sort_order, created_at, id loop
    ids := array(select distinct unnest(b.scope_ids));
    if cardinality(ids) < 2 then continue; end if;
    if exists (
      select 1 from unnest(ids) as s(scope)
      where not exists (
        select 1 from estimate_groups g
        where g.job_id = target_job_id and g.scope_id = s.scope and g.role = 'choice' and g.included
          and (g.id = any(b.choice_ids)
            or not exists (select 1 from estimate_groups l where l.scope_id = s.scope and l.id = any(b.choice_ids))))
    ) then continue; end if;
    select coalesce(sum(price), 0) into base
    from estimate_groups where job_id = target_job_id and role = 'choice' and included and scope_id = any(ids);
    amount := case when b.kind = 'percent' then round(base * b.value / 100, 2) else b.value end;
    amount := least(amount, base, remaining);
    if amount <= 0 then continue; end if;
    remaining := remaining - amount;
    result := result || jsonb_build_object('id', b.id, 'label', coalesce(nullif(btrim(b.label), ''), 'Bundle savings'), 'amount', amount);
  end loop;
  return result;
end;
$$;
revoke all on function _bundle_savings(uuid) from public, anon, authenticated;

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
  savings jsonb := '[]'::jsonb;
  savings_total numeric := 0;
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

  if job_mode = 'scopes' then
    -- An add-on only counts with its scope.
    update estimate_groups a set included = false
    where a.job_id = target_job_id and a.role = 'addon' and a.scope_id is not null and a.included
      and not exists (select 1 from estimate_groups c where c.scope_id = a.scope_id and c.role = 'choice' and c.included);
    if not exists (select 1 from estimate_groups where job_id = target_job_id and role = 'choice' and included) then
      raise exception 'Please pick at least one scope before submitting';
    end if;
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

  -- Scopes print in order, each followed by its add-ons, then whole project
  -- add-ons, then General Conditions.
  select coalesce(jsonb_agg(line order by gc_last, scope_order, scope_key, add_on, grp_order, grp_id, item_order), '[]'::jsonb)
  into addl_items
  from (
    select eg.is_general_conditions as gc_last, s.sort_order as scope_order, s.id as scope_key,
      (s.id is not null and eg.role = 'addon') as add_on,
      eg.sort_order as grp_order, eg.id as grp_id, coalesce(item.ord, 0) as item_order,
      case
        when item.val is null then jsonb_build_object('text', '[' || _estimate_pick_label(eg.id) || ']', 'group_id', eg.id)
        else item.val || jsonb_build_object('text', '[' || _estimate_pick_label(eg.id) || '] ' || coalesce(item.val ->> 'text', ''), 'group_id', eg.id)
      end as line
    from estimate_groups eg
    left join estimate_scopes s on s.id = eg.scope_id
    left join lateral jsonb_array_elements(eg.scope_items) with ordinality as item(val, ord) on true
    where eg.job_id = target_job_id and eg.included = true
  ) lines;

  -- Bundle savings come off the price. General Conditions is not reduced.
  if job_mode = 'scopes' then
    savings := _bundle_savings(target_job_id);
    select coalesce(sum((s ->> 'amount')::numeric), 0) into savings_total from jsonb_array_elements(savings) s;
  end if;

  update jobs
  set scope_items = coalesce(base_scope, '[]'::jsonb) || addl_items,
      estimate_savings = case when jsonb_array_length(savings) > 0 then savings end,
      estimate_groups_submitted_at = now()
  where id = target_job_id;

  update job_financials
  set contract_price = base_price + addl_price - savings_total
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
