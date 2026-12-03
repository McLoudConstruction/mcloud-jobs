-- Run in Supabase SQL Editor after migration 181. Safe to re-run.
--
-- Portal rebuild, Phase 0 (safety fixes).
--
--  1. Cost, margin and sales tax move to a staff only table. Customers can
--     read their own jobs, estimate_scope_options and estimate_groups rows,
--     so those values must not live there. The old columns stay in place and
--     are kept empty by triggers: the app still writes to them, and the
--     trigger files the value in estimate_costs instead.
--  2. The over budget alert reads the new table.
--  3. submit_estimate_groups reads the new table, keeps every field on each
--     scope line, and uses "Choices" and "Options" wording.
--  4. Customers only get material photos for work that is actually on their
--     estimate, and can open the ones staff uploaded.
--  5. A customer cannot sign a contract while their Choices or Options are
--     still waiting to be submitted. Staff are not blocked.
--
-- Rollback: database/rollbacks/rollback-182-portal-safety.sql

-- ─── 1. Staff only cost storage ────────────────────────────────────────
create table if not exists estimate_costs (
  record_type text not null check (record_type in ('job', 'scope_option', 'estimate_group')),
  record_id uuid not null,
  job_id uuid not null,
  estimate_margin_percent numeric,
  estimate_sales_tax_percent numeric,
  projected_cost numeric,
  estimate_base_projected_cost numeric,
  updated_at timestamptz not null default now(),
  primary key (record_type, record_id)
);
create index if not exists estimate_costs_job_id_idx on estimate_costs (job_id);

alter table estimate_costs enable row level security;
drop policy if exists "Admin full access to estimate_costs" on estimate_costs;
create policy "Admin full access to estimate_costs" on estimate_costs for all
  using (is_admin()) with check (is_admin());

-- Copy what is already saved. "do update" keeps a re-run harmless: by then
-- the source columns are empty, so coalesce keeps the stored value.
insert into estimate_costs (record_type, record_id, job_id, estimate_margin_percent, estimate_sales_tax_percent, projected_cost, estimate_base_projected_cost)
select 'job', id, id, estimate_margin_percent, estimate_sales_tax_percent, projected_cost, estimate_base_projected_cost
from jobs
where num_nonnulls(estimate_margin_percent, estimate_sales_tax_percent, projected_cost, estimate_base_projected_cost) > 0
on conflict (record_type, record_id) do update set
  estimate_margin_percent = coalesce(excluded.estimate_margin_percent, estimate_costs.estimate_margin_percent),
  estimate_sales_tax_percent = coalesce(excluded.estimate_sales_tax_percent, estimate_costs.estimate_sales_tax_percent),
  projected_cost = coalesce(excluded.projected_cost, estimate_costs.projected_cost),
  estimate_base_projected_cost = coalesce(excluded.estimate_base_projected_cost, estimate_costs.estimate_base_projected_cost);

insert into estimate_costs (record_type, record_id, job_id, estimate_margin_percent, estimate_sales_tax_percent, projected_cost)
select 'scope_option', id, job_id, estimate_margin_percent, estimate_sales_tax_percent, projected_cost
from estimate_scope_options
where num_nonnulls(estimate_margin_percent, estimate_sales_tax_percent, projected_cost) > 0
on conflict (record_type, record_id) do update set
  estimate_margin_percent = coalesce(excluded.estimate_margin_percent, estimate_costs.estimate_margin_percent),
  estimate_sales_tax_percent = coalesce(excluded.estimate_sales_tax_percent, estimate_costs.estimate_sales_tax_percent),
  projected_cost = coalesce(excluded.projected_cost, estimate_costs.projected_cost);

insert into estimate_costs (record_type, record_id, job_id, estimate_margin_percent, estimate_sales_tax_percent, projected_cost)
select 'estimate_group', id, job_id, estimate_margin_percent, estimate_sales_tax_percent, projected_cost
from estimate_groups
where num_nonnulls(estimate_margin_percent, estimate_sales_tax_percent, projected_cost) > 0
on conflict (record_type, record_id) do update set
  estimate_margin_percent = coalesce(excluded.estimate_margin_percent, estimate_costs.estimate_margin_percent),
  estimate_sales_tax_percent = coalesce(excluded.estimate_sales_tax_percent, estimate_costs.estimate_sales_tax_percent),
  projected_cost = coalesce(excluded.projected_cost, estimate_costs.projected_cost);

-- One trigger per column, so it only fires when a statement actually sets
-- that column. Setting it to null therefore clears the stored value, and an
-- unrelated update leaves it alone.
-- Row level security already decides who may write these three tables. The
-- one customer path that sets a cost is submit_estimate_groups below.
create or replace function stash_estimate_cost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  kind text := tg_argv[0];
  col text := tg_argv[1];
  row_json jsonb := to_jsonb(new);
  incoming numeric := (row_json ->> col)::numeric;
  owner_job uuid;
begin
  if tg_op = 'INSERT' and incoming is null then
    return new;
  end if;
  owner_job := case when kind = 'job' then (row_json ->> 'id')::uuid else (row_json ->> 'job_id')::uuid end;
  execute format(
    'insert into estimate_costs (record_type, record_id, job_id, %1$I) values ($1, $2, $3, $4)
     on conflict (record_type, record_id) do update set %1$I = excluded.%1$I, updated_at = now()', col)
  using kind, (row_json ->> 'id')::uuid, owner_job, incoming;
  new := jsonb_populate_record(new, jsonb_build_object(col, null));
  return new;
end;
$$;

create or replace function drop_estimate_cost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from estimate_costs where record_type = tg_argv[0] and record_id = old.id;
  return old;
end;
$$;

do $$
declare
  spec record;
begin
  for spec in
    select * from (values
      ('jobs', 'job', 'estimate_margin_percent'),
      ('jobs', 'job', 'estimate_sales_tax_percent'),
      ('jobs', 'job', 'projected_cost'),
      ('jobs', 'job', 'estimate_base_projected_cost'),
      ('estimate_scope_options', 'scope_option', 'estimate_margin_percent'),
      ('estimate_scope_options', 'scope_option', 'estimate_sales_tax_percent'),
      ('estimate_scope_options', 'scope_option', 'projected_cost'),
      ('estimate_groups', 'estimate_group', 'estimate_margin_percent'),
      ('estimate_groups', 'estimate_group', 'estimate_sales_tax_percent'),
      ('estimate_groups', 'estimate_group', 'projected_cost')
    ) as t(tbl, kind, col)
  loop
    execute format('drop trigger if exists zz_stash_%s on %I', spec.col, spec.tbl);
    execute format(
      'create trigger zz_stash_%1$s before insert or update of %1$I on %2$I
       for each row execute function stash_estimate_cost(%3$L, %1$L)', spec.col, spec.tbl, spec.kind);
  end loop;
  for spec in
    select * from (values
      ('jobs', 'job'), ('estimate_scope_options', 'scope_option'), ('estimate_groups', 'estimate_group')
    ) as t(tbl, kind)
  loop
    execute format('drop trigger if exists zz_drop_estimate_cost on %I', spec.tbl);
    execute format('create trigger zz_drop_estimate_cost after delete on %I for each row execute function drop_estimate_cost(%L)', spec.tbl, spec.kind);
  end loop;
end $$;

-- Empty the old columns. The triggers are switched off for this one step so
-- the copy made above is not overwritten with the empty values.
do $$
declare
  spec record;
begin
  for spec in
    select * from (values
      ('jobs', 'estimate_margin_percent'), ('jobs', 'estimate_sales_tax_percent'),
      ('jobs', 'projected_cost'), ('jobs', 'estimate_base_projected_cost'),
      ('estimate_scope_options', 'estimate_margin_percent'), ('estimate_scope_options', 'estimate_sales_tax_percent'),
      ('estimate_scope_options', 'projected_cost'),
      ('estimate_groups', 'estimate_margin_percent'), ('estimate_groups', 'estimate_sales_tax_percent'),
      ('estimate_groups', 'projected_cost')
    ) as t(tbl, col)
  loop
    execute format('alter table %I disable trigger zz_stash_%s', spec.tbl, spec.col);
    execute format('update %I set %I = null where %I is not null', spec.tbl, spec.col, spec.col);
    execute format('alter table %I enable trigger zz_stash_%s', spec.tbl, spec.col);
  end loop;
end $$;

-- ─── 2. Over budget alert reads the new table ──────────────────────────
create or replace function check_job_over_budget()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  affected_job_id uuid := coalesce(new.job_id, old.job_id);
  v_budget numeric;
  v_total numeric;
  v_already_notified boolean;
  v_job_number text;
  v_customer_name text;
begin
  select coalesce(c.projected_cost, j.projected_cost), j.over_budget_notified, j.job_number, j.customer_name
  into v_budget, v_already_notified, v_job_number, v_customer_name
  from jobs j
  left join estimate_costs c on c.record_type = 'job' and c.record_id = j.id
  where j.id = affected_job_id;

  if v_budget is null or v_budget <= 0 then
    return coalesce(new, old);
  end if;

  select coalesce(sum(amount), 0) into v_total from job_costs where job_id = affected_job_id;

  if v_total > v_budget and not coalesce(v_already_notified, false) then
    insert into notifications (job_id, message)
    values (
      affected_job_id,
      format('Over budget: Job %s is now %s over its %s budget (%s spent/committed vs %s budgeted).',
        coalesce(v_job_number, v_customer_name, ''),
        to_char(v_total - v_budget, 'FM$999,999,990.00'),
        to_char(v_budget, 'FM$999,999,990.00'),
        to_char(v_total, 'FM$999,999,990.00'),
        to_char(v_budget, 'FM$999,999,990.00')
      )
    );
    update jobs set over_budget_notified = true where id = affected_job_id;
  elsif v_total <= v_budget and v_already_notified then
    update jobs set over_budget_notified = false where id = affected_job_id;
  end if;

  return coalesce(new, old);
end;
$$;

-- ─── 3. Submit ─────────────────────────────────────────────────────────
-- Same steps as migration 178. Differences: cost values come from
-- estimate_costs, every field on a scope line is carried through (not just
-- its text), and the messages use the words the customer sees.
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

-- ─── 4. Material photos ────────────────────────────────────────────────
-- A material belongs on the customer's estimate when it is part of the base
-- (including work copied in from an Option they submitted) and, on a Choices
-- estimate, either shared or part of the Choice they picked.
create or replace function material_is_on_estimate(p_job_id uuid, p_group_id uuid, p_option_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_group_id is null
    and (p_option_id is null
      or p_option_id = (select selected_scope_option_id from jobs where id = p_job_id));
$$;
revoke all on function material_is_on_estimate(uuid, uuid, uuid) from public;
grant execute on function material_is_on_estimate(uuid, uuid, uuid) to authenticated;

create or replace function get_job_material_photos(target_job_id uuid)
returns table(description text, image_url text, image_storage_path text)
language sql
stable
security definer
set search_path = public
as $$
  select i.description, i.image_url, i.image_storage_path
  from job_estimate_items i
  where i.job_id = target_job_id
    and i.category = 'material'
    and (i.image_url is not null or i.image_storage_path is not null)
    and material_is_on_estimate(i.job_id, i.group_id, i.option_id)
    and (has_job_portal_access(target_job_id) or is_admin());
$$;
grant execute on function get_job_material_photos(uuid) to authenticated;

create or replace function can_view_estimate_material_file(object_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from job_estimate_items i
    where i.image_storage_path = object_name
      and i.category = 'material'
      and material_is_on_estimate(i.job_id, i.group_id, i.option_id)
      and has_job_portal_access(i.job_id)
  );
$$;
grant execute on function can_view_estimate_material_file(text) to authenticated;

drop policy if exists "Customers can view material photos on their estimate" on storage.objects;
create policy "Customers can view material photos on their estimate" on storage.objects for select
  using (bucket_id = 'job-photos' and can_view_estimate_material_file(name));

-- ─── 5. No contract signature while selections are open ────────────────
create or replace function block_signature_before_selections()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if is_admin() or auth.uid() is null then
    return new;
  end if;
  if (new.contract_signatures -> 'owner' ->> 'signature') is null
     or (new.contract_signatures -> 'owner') is not distinct from (old.contract_signatures -> 'owner') then
    return new;
  end if;
  if new.estimate_groups_submitted_at is null and (
       (new.estimate_mode = 'multi' and exists (select 1 from estimate_scope_options where job_id = new.id))
       or exists (select 1 from estimate_groups where job_id = new.id)
     ) then
    raise exception 'Please submit your selections on your estimate before signing the contract.';
  end if;
  return new;
end;
$$;

drop trigger if exists zz_block_signature_before_selections on jobs;
create trigger zz_block_signature_before_selections
  before update of contract_signatures on jobs
  for each row execute function block_signature_before_selections();
