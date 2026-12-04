-- 222: estimates with several top level scopes. The customer picks any or all,
-- at least one. A scope can have its own choices (pick one) and add-ons.
-- Safe to run more than once. Rollback: rollback/supabase-migration-222-rollback.sql
begin;

create table if not exists estimate_scopes (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  label text not null,
  description text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists estimate_scopes_job_idx on estimate_scopes (job_id, sort_order);
alter table estimate_scopes enable row level security;
drop policy if exists "Admin full access to estimate_scopes" on estimate_scopes;
create policy "Admin full access to estimate_scopes" on estimate_scopes for all using (is_admin()) with check (is_admin());
drop policy if exists "Customers can view scopes on their own jobs" on estimate_scopes;
create policy "Customers can view scopes on their own jobs" on estimate_scopes for select using (has_job_portal_access(job_id));

-- Everything priceable stays an estimate_groups row. 'choice' is a way of doing
-- a scope (a scope with one way has one row); 'addon' is optional on top, for a
-- scope or, with no scope, for the whole project.
alter table estimate_groups add column if not exists scope_id uuid references estimate_scopes(id) on delete cascade;
alter table estimate_groups add column if not exists role text not null default 'addon';
alter table estimate_groups drop constraint if exists estimate_groups_role_check;
alter table estimate_groups add constraint estimate_groups_role_check
  check (role in ('choice', 'addon') and (role <> 'choice' or scope_id is not null));
create unique index if not exists estimate_groups_one_pick on estimate_groups (scope_id) where role = 'choice' and included;

alter table jobs drop constraint if exists jobs_estimate_mode_check;
alter table jobs add constraint jobs_estimate_mode_check check (estimate_mode in ('single', 'multi', 'scopes'));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'estimate_scopes') then
    alter publication supabase_realtime add table estimate_scopes;
  end if;
end $$;

-- What a picked row is called in the submitted scope: "Shower", "Shower: Tile",
-- "Shower: Niche", or the add-on's own name.
create or replace function _estimate_pick_label(target_group_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when s.id is null then g.label
    when g.role = 'choice' and (select count(*) from estimate_groups c where c.scope_id = s.id and c.role = 'choice') < 2 then s.label
    else s.label || ': ' || g.label
  end
  from estimate_groups g left join estimate_scopes s on s.id = g.scope_id
  where g.id = target_group_id
$$;
revoke all on function _estimate_pick_label(uuid) from public, anon, authenticated;

create or replace function toggle_estimate_alternate(target_group_id uuid, include_it boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g estimate_groups%rowtype;
  locked_at timestamptz;
begin
  select * into g from estimate_groups where id = target_group_id;
  if g.id is null then
    raise exception 'That option was not found';
  end if;
  if not has_job_portal_access(g.job_id) then
    raise exception 'Not authorized';
  end if;
  -- One change at a time per project, so two taps cannot pick two choices.
  select estimate_groups_submitted_at into locked_at from jobs where id = g.job_id for update;
  if locked_at is not null then
    raise exception 'Your selections have already been submitted and can no longer be changed';
  end if;
  if g.is_general_conditions then
    raise exception 'General conditions are added automatically';
  end if;

  if g.scope_id is not null then
    if include_it and g.role = 'choice' then
      update estimate_groups set included = false
      where scope_id = g.scope_id and role = 'choice' and included and id <> g.id;
    elsif include_it and not exists (select 1 from estimate_groups where scope_id = g.scope_id and role = 'choice' and included) then
      raise exception 'Add that scope first';
    end if;
  end if;

  update estimate_groups set included = include_it where id = g.id;

  -- Leaving a scope out takes its add-ons with it.
  if not include_it and g.role = 'choice'
     and not exists (select 1 from estimate_groups where scope_id = g.scope_id and role = 'choice' and included) then
    update estimate_groups set included = false where scope_id = g.scope_id and role = 'addon' and included;
  end if;
end;
$$;
grant execute on function toggle_estimate_alternate(uuid, boolean) to authenticated;

create or replace function _apply_sign_picks(target_job_id uuid, choice_id uuid, option_ids uuid[], target_proposal_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  p proposals%rowtype;
  g record;
begin
  select * into j from jobs where id = target_job_id;
  if target_proposal_id is not null then
    select * into p from proposals where id = target_proposal_id and job_id = target_job_id and sent_at is not null;
    if not found then raise exception 'That version of the estimate is not available to sign'; end if;
    update jobs set selected_proposal_id = p.id, scope_items = p.scope_items, additional_terms = p.additional_terms,
      estimate_groups_submitted_at = coalesce(estimate_groups_submitted_at, now())
    where id = target_job_id;
    update job_financials set contract_price = p.contract_price where job_id = target_job_id;
    return;
  end if;
  if j.estimate_groups_submitted_at is not null then return; end if;
  if not (exists (select 1 from estimate_groups where job_id = target_job_id)
      or (j.estimate_mode = 'multi' and exists (select 1 from estimate_scope_options where job_id = target_job_id))) then
    return;
  end if;
  if j.estimate_mode = 'scopes' then
    if not exists (select 1 from estimate_groups where job_id = target_job_id and role = 'choice'
                   and id = any(coalesce(option_ids, '{}'::uuid[]))) then
      raise exception 'Please pick at least one scope first';
    end if;
    if exists (select 1 from estimate_groups where job_id = target_job_id and role = 'choice'
               and id = any(option_ids) group by scope_id having count(*) > 1) then
      raise exception 'Pick only one choice in each scope';
    end if;
  end if;
  if j.estimate_mode = 'multi' then
    if choice_id is null then raise exception 'Please pick one of the Choices first'; end if;
    perform pick_scope_option(target_job_id, choice_id);
  end if;
  -- Take things off first, then add: a scope's choices before its add-ons.
  for g in select id from estimate_groups
           where job_id = target_job_id and not is_general_conditions and included
             and not (id = any(coalesce(option_ids, '{}'::uuid[])))
           order by (role = 'choice'), sort_order loop
    perform toggle_estimate_alternate(g.id, false);
  end loop;
  for g in select id from estimate_groups
           where job_id = target_job_id and not is_general_conditions
             and id = any(coalesce(option_ids, '{}'::uuid[]))
           order by (role <> 'choice'), sort_order loop
    perform toggle_estimate_alternate(g.id, true);
  end loop;
  perform submit_estimate_groups(target_job_id);
end;
$$;
revoke all on function _apply_sign_picks(uuid, uuid, uuid[], uuid) from public, anon, authenticated;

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

-- An estimate with scopes is not sent while any part has no price.
create or replace function trg_scopes_ready_to_send()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.estimate_mode = 'scopes' and new.proposal_sent_at is not null and old.proposal_sent_at is null then
    if not exists (select 1 from estimate_scopes where job_id = new.id)
       or exists (select 1 from estimate_scopes s where s.job_id = new.id
                  and not exists (select 1 from estimate_groups g where g.scope_id = s.id and g.role = 'choice')) then
      raise exception 'Every scope needs something to price';
    end if;
    if exists (select 1 from estimate_groups where job_id = new.id and not is_general_conditions and coalesce(price, 0) <= 0) then
      raise exception 'Every scope and add-on needs a price';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function trg_scopes_ready_to_send() from public, anon, authenticated;
drop trigger if exists scopes_ready_to_send on jobs;
create trigger scopes_ready_to_send before update of proposal_sent_at on jobs
  for each row execute function trg_scopes_ready_to_send();

-- Switches an unsent estimate to separate scopes. Work already there becomes the
-- first scope (Choices stay choices inside it). Add-ons stay whole project.
create or replace function start_estimate_scopes(target_job_id uuid, first_label text)
returns void language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  c record;
  scope uuid;
  made uuid;
  total numeric;
  has_work boolean;
  next_order integer := 0;
begin
  if not coalesce(is_admin(), false) then raise exception 'Not authorized'; end if;
  select * into j from jobs where id = target_job_id for update;
  if not found then raise exception 'Project not found'; end if;
  if j.estimate_mode = 'scopes' then return; end if;
  if j.estimate_groups_submitted_at is not null or j.contract_finalized_at is not null or j.proposal_sent_at is not null then
    raise exception 'The type can only change before the estimate is sent';
  end if;

  -- A general conditions checklist by work day or by Choice does not carry over.
  if exists (select 1 from estimate_gc where job_id = target_job_id and method is distinct from 'percent') then
    delete from estimate_gc where job_id = target_job_id;
    delete from estimate_groups where job_id = target_job_id and is_general_conditions;
  end if;

  select contract_price into total from job_financials where job_id = target_job_id;
  has_work := (j.estimate_mode = 'multi' and exists (select 1 from estimate_scope_options where job_id = target_job_id))
    or (j.estimate_mode <> 'multi' and (
      coalesce(total, 0) > 0
      or exists (select 1 from jsonb_array_elements(coalesce(j.scope_items, '[]'::jsonb)) l where btrim(coalesce(l ->> 'text', '')) <> '')
      or exists (select 1 from job_estimate_items where job_id = target_job_id and option_id is null and group_id is null and merged_from_group_id is null)));

  update jobs set estimate_mode = 'scopes' where id = target_job_id;

  if has_work then
    insert into estimate_scopes (job_id, label, sort_order)
    values (target_job_id, coalesce(nullif(btrim(first_label), ''), 'Scope 1'), 0) returning id into scope;

    if j.estimate_mode = 'multi' then
      for c in select o.*, k.estimate_margin_percent as margin, k.estimate_sales_tax_percent as tax, k.projected_cost as cost
               from estimate_scope_options o
               left join estimate_costs k on k.record_type = 'scope_option' and k.record_id = o.id
               where o.job_id = target_job_id order by o.sort_order, o.created_at loop
        insert into estimate_groups (job_id, kind, label, description, sort_order, price, scope_items, duration_days,
          estimate_margin_percent, estimate_sales_tax_percent, projected_cost, scope_id, role)
        values (target_job_id, 'alternate', c.label, c.description, next_order, c.price, c.scope_items, c.duration_days,
          c.margin, c.tax, c.cost, scope, 'choice') returning id into made;
        next_order := next_order + 1;
        update job_estimate_items set option_id = null, group_id = made where job_id = target_job_id and option_id = c.id;
        update estimate_line_media set source_kind = 'group', source_id = made
        where job_id = target_job_id and source_kind = 'option' and source_id = c.id;
        insert into estimate_group_actions (job_id, group_id, description, trade, unit_label, quantity, area)
        select job_id, made, description, trade, unit_label, quantity, area
        from job_scope_actions where job_id = target_job_id and merged_from_group_id is null;
      end loop;
      delete from estimate_scope_options where job_id = target_job_id;
    else
      insert into estimate_groups (job_id, kind, label, sort_order, price, scope_items,
        estimate_margin_percent, estimate_sales_tax_percent, projected_cost, scope_id, role)
      select target_job_id, 'alternate', coalesce(nullif(btrim(first_label), ''), 'Scope 1'), 0, nullif(total, 0), coalesce(j.scope_items, '[]'::jsonb),
        k.estimate_margin_percent, k.estimate_sales_tax_percent, k.projected_cost, scope, 'choice'
      from (select 1) one
      left join estimate_costs k on k.record_type = 'job' and k.record_id = target_job_id
      returning id into made;
      update job_estimate_items set group_id = made
      where job_id = target_job_id and option_id is null and group_id is null and merged_from_group_id is null;
      update estimate_line_media set source_kind = 'group', source_id = made
      where job_id = target_job_id and source_kind = 'job';
      insert into estimate_group_actions (job_id, group_id, description, trade, unit_label, quantity, area)
      select job_id, made, description, trade, unit_label, quantity, area
      from job_scope_actions where job_id = target_job_id and merged_from_group_id is null;
    end if;
    delete from job_scope_actions where job_id = target_job_id and merged_from_group_id is null;
  end if;

  update jobs set scope_items = '[]'::jsonb, projected_cost = null,
    selected_scope_option_id = null, recommended_scope_option_id = null
  where id = target_job_id;
  update job_financials set contract_price = 0 where job_id = target_job_id;
end;
$$;
revoke all on function start_estimate_scopes(uuid, text) from public, anon;
grant execute on function start_estimate_scopes(uuid, text) to authenticated;

-- Goes back, while there is at most one scope. One way of doing it becomes the
-- single scope again; several become Choices.
create or replace function stop_estimate_scopes(target_job_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  c record;
  scope uuid;
  made uuid;
  scopes integer;
  ways integer;
begin
  if not coalesce(is_admin(), false) then raise exception 'Not authorized'; end if;
  select * into j from jobs where id = target_job_id for update;
  if not found then raise exception 'Project not found'; end if;
  if j.estimate_mode <> 'scopes' then return; end if;
  if j.estimate_groups_submitted_at is not null or j.contract_finalized_at is not null or j.proposal_sent_at is not null then
    raise exception 'The type can only change before the estimate is sent';
  end if;
  select count(*) into scopes from estimate_scopes where job_id = target_job_id;
  if scopes > 1 then raise exception 'Delete all but one scope first'; end if;
  select id into scope from estimate_scopes where job_id = target_job_id;
  select count(*) into ways from estimate_groups where scope_id = scope and role = 'choice';

  -- The scope's add-ons become whole project add-ons.
  update estimate_groups set scope_id = null where scope_id = scope and role = 'addon';
  update jobs set estimate_mode = case when ways > 1 then 'multi' else 'single' end where id = target_job_id;

  for c in select g.*, k.estimate_margin_percent as margin, k.estimate_sales_tax_percent as tax, k.projected_cost as cost
           from estimate_groups g
           left join estimate_costs k on k.record_type = 'estimate_group' and k.record_id = g.id
           where g.scope_id = scope and g.role = 'choice' order by g.sort_order, g.created_at loop
    if ways > 1 then
      insert into estimate_scope_options (job_id, label, description, sort_order, price, scope_items, duration_days,
        estimate_margin_percent, estimate_sales_tax_percent, projected_cost)
      values (target_job_id, c.label, c.description, c.sort_order, c.price, c.scope_items, c.duration_days, c.margin, c.tax, c.cost)
      returning id into made;
      update job_estimate_items set group_id = null, option_id = made where group_id = c.id;
      update estimate_line_media set source_kind = 'option', source_id = made
      where job_id = target_job_id and source_kind = 'group' and source_id = c.id;
    else
      update jobs set scope_items = c.scope_items, projected_cost = c.cost,
        estimate_margin_percent = c.margin, estimate_sales_tax_percent = c.tax where id = target_job_id;
      update job_financials set contract_price = coalesce(c.price, 0) where job_id = target_job_id;
      update job_estimate_items set group_id = null where group_id = c.id;
      update estimate_line_media set source_kind = 'job', source_id = target_job_id
      where job_id = target_job_id and source_kind = 'group' and source_id = c.id;
    end if;
    if not exists (select 1 from job_scope_actions where job_id = target_job_id) then
      insert into job_scope_actions (job_id, description, trade, unit_label, quantity, area)
      select job_id, description, trade, unit_label, quantity, area from estimate_group_actions where group_id = c.id;
    end if;
  end loop;
  delete from estimate_scopes where job_id = target_job_id;
end;
$$;
revoke all on function stop_estimate_scopes(uuid) from public, anon;
grant execute on function stop_estimate_scopes(uuid) to authenticated;

commit;
