-- A sub can request a meeting that isn't tied to a project.
alter table schedule_requests alter column job_id drop not null;

create or replace function request_schedule_event(
  target_company_id uuid,
  target_job_id uuid,
  event_type_in text,
  description_in text,
  requested_date_in date,
  requested_time_in time default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_email text := auth.jwt()->>'email';
  new_id uuid;
  company_name_text text;
  kind text := coalesce(nullif(trim(event_type_in), ''), 'meeting');
  event_label text;
begin
  if not is_sub_portal_member(target_company_id) then
    raise exception 'Not authorized';
  end if;

  if target_job_id is null then
    if kind not in ('meeting', 'other') then
      raise exception 'Choose a project for this kind of request';
    end if;
  elsif not (
    exists (select 1 from sub_visible_jobs where id = target_job_id)
    or exists (
      select 1 from rfp_recipients rr
      join rfps r on r.id = rr.rfp_id
      where rr.company_id = target_company_id and r.job_id = target_job_id
    )
  ) then
    raise exception 'That job is not visible to this company';
  end if;
  if requested_date_in is null then
    raise exception 'Pick a date';
  end if;

  insert into schedule_requests (company_id, job_id, event_type, description, requested_date, requested_time, requested_by_email)
  values (target_company_id, target_job_id, kind, nullif(trim(description_in), ''), requested_date_in, requested_time_in, caller_email)
  returning id into new_id;

  select company_name into company_name_text from companies where id = target_company_id;
  event_label := coalesce(nullif(trim(description_in), ''), initcap(replace(kind, '_', ' ')));
  insert into notifications (message, job_id)
  values (coalesce(company_name_text, 'A subcontractor') || ' requested a schedule event for ' || to_char(requested_date_in, 'Mon DD') || ': ' || left(event_label, 100), target_job_id);

  return new_id;
end;
$$;

create or replace function resolve_schedule_request(target_request_id uuid, approve boolean, staff_note_in text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  req record;
  new_event_id uuid;
  event_text text;
begin
  if not is_admin() then
    raise exception 'Not authorized';
  end if;
  select * into req from schedule_requests where id = target_request_id;
  if req is null then
    raise exception 'Request not found';
  end if;
  if req.status != 'pending' then
    raise exception 'Request already resolved';
  end if;

  if approve then
    event_text := req.description;
    -- With no project to name it, the calendar entry names the company.
    if req.job_id is null then
      select concat_ws(': ', company_name, req.description) into event_text from companies where id = req.company_id;
    end if;
    insert into schedule_events (event_type, description, event_date, event_time, job_id, invited_company_ids)
    values (req.event_type, event_text, req.requested_date, req.requested_time, req.job_id, array[req.company_id])
    returning id into new_event_id;
  end if;

  update schedule_requests
  set status = case when approve then 'approved' else 'declined' end,
      staff_note = nullif(trim(staff_note_in), ''),
      resolved_at = now(),
      schedule_event_id = new_event_id
  where id = target_request_id;
end;
$$;
