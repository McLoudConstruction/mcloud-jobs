-- Portal v3 Selections: decide-by date, price effect, order lock, and a
-- one-step customer choose function. Safe to re-run.

alter table material_selections
  add column if not exists decide_by date,
  add column if not exists why text,
  add column if not exists ordered_at timestamptz;

alter table material_selection_options
  add column if not exists price_delta numeric(12,2) not null default 0,
  add column if not exists care_note text;

-- Customer picks (and may change the pick) until the office marks it ordered.
-- Choosing finalizes that selection; there is no separate "submit all" step in
-- the v3 portal. A priced pick is NOT added to the contract here: the office
-- turns it into a change order, so the customer reviews it deliberately.
create or replace function choose_selection_option(target_selection_id uuid, chosen_option_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job uuid;
  v_title text;
  v_ordered timestamptz;
  v_label text;
  v_delta numeric;
begin
  select job_id, title, ordered_at into v_job, v_title, v_ordered
  from material_selections where id = target_selection_id and sent_at is not null;
  if v_job is null then raise exception 'Selection not found or not yet sent'; end if;
  if not has_job_portal_access(v_job) then raise exception 'Not authorized'; end if;
  if v_ordered is not null then raise exception 'This has already been ordered and can no longer be changed'; end if;

  select coalesce(nullif(trim(concat_ws(' ', brand, item, color)), ''), 'an option'), price_delta
    into v_label, v_delta
  from material_selection_options
  where id = chosen_option_id and selection_id = target_selection_id;
  if v_label is null then raise exception 'That option does not belong to this selection'; end if;

  update material_selections
  set selected_option_id = chosen_option_id, status = 'approved', approved_at = now()
  where id = target_selection_id;

  insert into notifications (message, job_id)
  values (format('Customer picked %s for %s%s.', v_label, v_title,
    case when v_delta <> 0 then format(' (price effect %s$%s, needs a change order)', case when v_delta > 0 then '+' else '-' end, abs(v_delta)) else '' end), v_job);
end;
$$;
grant execute on function choose_selection_option(uuid, uuid) to authenticated;
