-- Removes separate scopes. Refuses while any estimate still uses them. After
-- running, the earlier versions of the three pick and submit functions are back.
begin;
do $$ begin
  if exists (select 1 from jobs where estimate_mode = 'scopes') then
    raise exception 'Some estimates use separate scopes. Change or delete them first';
  end if;
end $$;
drop trigger if exists scopes_ready_to_send on jobs;
drop function if exists trg_scopes_ready_to_send();
drop function if exists start_estimate_scopes(uuid, text);
drop function if exists stop_estimate_scopes(uuid);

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
  if j.estimate_mode = 'multi' then
    if choice_id is null then raise exception 'Please pick one of the Choices first'; end if;
    perform pick_scope_option(target_job_id, choice_id);
  end if;
  for g in select id, included from estimate_groups
           where job_id = target_job_id and coalesce(is_general_conditions, false) = false loop
    if g.included is distinct from (g.id = any(coalesce(option_ids, '{}'::uuid[]))) then
      perform toggle_estimate_alternate(g.id, g.id = any(coalesce(option_ids, '{}'::uuid[])));
    end if;
  end loop;
  perform submit_estimate_groups(target_job_id);
end;
$$;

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

drop function if exists _estimate_pick_label(uuid);
drop index if exists estimate_groups_one_pick;
alter table estimate_groups drop constraint if exists estimate_groups_role_check;
alter table estimate_groups drop column if exists role;
alter table estimate_groups drop column if exists scope_id;
drop table if exists estimate_scopes;
alter table jobs drop constraint if exists jobs_estimate_mode_check;
alter table jobs add constraint jobs_estimate_mode_check check (estimate_mode in ('single', 'multi'));
commit;
