-- Answer schedule requests from the office inbox, including suggesting
-- another time, and tell the subcontractor what was decided.

alter table notifications add column if not exists source_id uuid;

alter table schedule_requests add column if not exists suggested_date date;
alter table schedule_requests add column if not exists suggested_time time;
alter table schedule_requests drop constraint if exists schedule_requests_status_check;
alter table schedule_requests add constraint schedule_requests_status_check
  check (status in ('pending', 'suggested', 'approved', 'declined'));

-- Older alerts were written in the same transaction as their request, so the
-- two carry the very same timestamp.
update notifications n set source_id = r.id
from schedule_requests r
where n.source_id is null and n.created_at = r.created_at
  and n.message like '% requested a schedule event for %';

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
  insert into notifications (message, job_id, source_id)
  values (coalesce(company_name_text, 'A subcontractor') || ' requested a schedule event for ' || to_char(requested_date_in, 'Mon DD') || ': ' || left(event_label, 100), target_job_id, new_id);

  return new_id;
end;
$$;

-- "Fri, Dec 4 at 10:00 AM"
create or replace function _schedule_when(d date, t time)
returns text language sql stable set search_path = public as $$
  select to_char(d, 'Dy, Mon FMDD') || coalesce(' at ' || to_char(d + t, 'FMHH12:MI AM'), '');
$$;

-- Puts the agreed time on the calendar and returns the new entry.
create or replace function _schedule_request_event(req schedule_requests, on_date date, at_time time)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  event_text text := req.description;
  new_event_id uuid;
begin
  -- With no project to name it, the calendar entry names the company.
  if req.job_id is null then
    select concat_ws(': ', company_name, req.description) into event_text from companies where id = req.company_id;
  end if;
  insert into schedule_events (event_type, description, event_date, event_time, job_id, invited_company_ids)
  values (req.event_type, event_text, on_date, at_time, req.job_id, array[req.company_id])
  returning id into new_event_id;
  return new_event_id;
end;
$$;
revoke all on function _schedule_request_event(schedule_requests, date, time) from public, anon, authenticated;

create or replace function resolve_schedule_request(target_request_id uuid, approve boolean, staff_note_in text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  req schedule_requests%rowtype;
  new_event_id uuid;
  note text := nullif(trim(staff_note_in), '');
begin
  if not is_admin() then
    raise exception 'Not authorized';
  end if;
  select * into req from schedule_requests where id = target_request_id for update;
  if req.id is null then
    raise exception 'Request not found';
  end if;
  if req.status not in ('pending', 'suggested') then
    raise exception 'Request already resolved';
  end if;

  if approve then
    new_event_id := _schedule_request_event(req, req.requested_date, req.requested_time);
  end if;

  update schedule_requests
  set status = case when approve then 'approved' else 'declined' end,
      staff_note = note,
      resolved_at = now(),
      schedule_event_id = new_event_id
  where id = target_request_id;

  insert into portal_notifications (recipient_kind, company_id, job_id, category, message, link_path, source_id)
  values ('subcontractor', req.company_id, req.job_id, 'schedule_change',
    'McLoud Construction ' || case when approve then 'approved' else 'declined' end || ' your request for '
      || _schedule_when(req.requested_date, req.requested_time) || '.' || coalesce(' ' || note, ''),
    '/sub-portal/calendar', req.id);
end;
$$;

create or replace function suggest_schedule_time(target_request_id uuid, date_in date, time_in time default null, staff_note_in text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  req schedule_requests%rowtype;
  note text := nullif(trim(staff_note_in), '');
begin
  if not is_admin() then
    raise exception 'Not authorized';
  end if;
  if date_in is null then
    raise exception 'Pick a date';
  end if;
  select * into req from schedule_requests where id = target_request_id for update;
  if req.id is null then
    raise exception 'Request not found';
  end if;
  if req.status not in ('pending', 'suggested') then
    raise exception 'Request already resolved';
  end if;

  update schedule_requests
  set status = 'suggested', suggested_date = date_in, suggested_time = time_in, staff_note = note
  where id = target_request_id;

  insert into portal_notifications (recipient_kind, company_id, job_id, category, message, link_path, source_id)
  values ('subcontractor', req.company_id, req.job_id, 'schedule_change',
    'McLoud Construction suggested another time: ' || _schedule_when(date_in, time_in) || '.'
      || ' Please accept or decline it on your schedule.' || coalesce(' Note: ' || note, ''),
    '/sub-portal/calendar', req.id);
end;
$$;
revoke all on function suggest_schedule_time(uuid, date, time, text) from public, anon;
grant execute on function suggest_schedule_time(uuid, date, time, text) to authenticated;

create or replace function answer_schedule_suggestion(target_request_id uuid, accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  req schedule_requests%rowtype;
  new_event_id uuid;
  company_name_text text;
begin
  select * into req from schedule_requests where id = target_request_id for update;
  if req.id is null or not is_sub_portal_member(req.company_id) then
    raise exception 'Not authorized';
  end if;
  if req.status <> 'suggested' then
    raise exception 'There is no suggested time waiting on this request';
  end if;

  if accept then
    new_event_id := _schedule_request_event(req, req.suggested_date, req.suggested_time);
  end if;

  update schedule_requests
  set status = case when accept then 'approved' else 'declined' end,
      resolved_at = now(),
      schedule_event_id = new_event_id
  where id = target_request_id;

  select company_name into company_name_text from companies where id = req.company_id;
  insert into notifications (message, job_id, source_id)
  values (coalesce(company_name_text, 'A subcontractor') || case when accept then ' accepted' else ' turned down' end
      || ' the suggested time of ' || _schedule_when(req.suggested_date, req.suggested_time)
      || coalesce(': ' || left(req.description, 100), ''), req.job_id, req.id);
end;
$$;
revoke all on function answer_schedule_suggestion(uuid, boolean) from public, anon;
grant execute on function answer_schedule_suggestion(uuid, boolean) to authenticated;
