-- 211: redesigned subcontractor portal. Run after 210. Safe to run more than once.
-- Adds the on/off switch (off), each login's language, and "pass on this bid".
begin;

alter table app_settings add column if not exists feature_sub_portal_v2 boolean not null default false;

-- Sign in and landing pages ask before anyone is signed in. It only ever
-- answers yes or no.
create or replace function sub_portal_v2_enabled()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select feature_sub_portal_v2 from app_settings where id = 1), false);
$$;
revoke all on function sub_portal_v2_enabled() from public;
grant execute on function sub_portal_v2_enabled() to anon, authenticated, service_role;

alter table sub_portal_users add column if not exists language text;
alter table sub_portal_users drop constraint if exists sub_portal_users_language_check;
alter table sub_portal_users add constraint sub_portal_users_language_check check (language is null or language in ('en', 'es'));

create or replace function set_sub_portal_language(language_in text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if language_in not in ('en', 'es') then raise exception 'Unknown language'; end if;
  update sub_portal_users set language = language_in
  where lower(trim(email)) = lower(trim(auth.jwt() ->> 'email'));
end;
$$;
revoke all on function set_sub_portal_language(text) from public, anon;
grant execute on function set_sub_portal_language(text) to authenticated;

-- ── Pass on a bid ──────────────────────────────────────────────────────
alter table rfp_recipients add column if not exists passed_at timestamptz;

create or replace function pass_on_rfp(target_recipient_id uuid, passing boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare
  rr rfp_recipients%rowtype;
  rfp_title text;
  rfp_job uuid;
  company_name_text text;
begin
  select * into rr from rfp_recipients where id = target_recipient_id for update;
  if rr.id is null or not is_sub_portal_admin(rr.company_id) then raise exception 'Not authorized'; end if;
  select title, job_id into rfp_title, rfp_job from rfps where id = rr.rfp_id and status = 'open';
  if not found or rr.status in ('awarded', 'not_awarded') then raise exception 'This request is closed'; end if;
  if (rr.passed_at is not null) = coalesce(passing, true) then return; end if;
  update rfp_recipients set passed_at = case when coalesce(passing, true) then now() end where id = rr.id;
  select company_name into company_name_text from companies where id = rr.company_id;
  insert into notifications (message, job_id)
  values (coalesce(company_name_text, 'A subcontractor')
    || case when coalesce(passing, true) then ' passed on "' else ' is looking again at "' end
    || coalesce(rfp_title, 'a request for proposal') || '".', rfp_job);
end;
$$;
revoke all on function pass_on_rfp(uuid, boolean) from public, anon;
grant execute on function pass_on_rfp(uuid, boolean) to authenticated;

-- Sending a bid after passing takes the pass back.
create or replace function trg_rfp_recipient_clear_pass()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.responded_at is distinct from old.responded_at and new.responded_at is not null then
    new.passed_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_rfp_recipient_clear_pass on rfp_recipients;
create trigger trg_rfp_recipient_clear_pass before update on rfp_recipients
  for each row execute function trg_rfp_recipient_clear_pass();

create or replace view sub_visible_rfps as
select
  rr.id, rr.company_id, rr.rfp_id, rr.status, rr.sent_at, rr.first_viewed_at, rr.responded_at,
  rr.proposal_amount, rr.proposal_duration, rr.proposal_exclusions, rr.proposal_text, rr.proposal_files,
  r.title, r.description, r.job_id, r.photo_ids,
  j.job_number, j.estimate_number, j.customer_name, j.job_type, j.stage, j.project_address,
  r.expected_by, j.project_number, rr.passed_at, r.status as rfp_status
from rfp_recipients rr
join rfps r on r.id = rr.rfp_id
left join jobs j on j.id = r.job_id
where is_sub_portal_admin(rr.company_id);
revoke all on sub_visible_rfps from public, anon, authenticated;
grant select on sub_visible_rfps to authenticated, service_role;

commit;
