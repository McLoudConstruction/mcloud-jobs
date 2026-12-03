-- 210: subcontractor portal permissions. Run in the Supabase SQL Editor. Safe to run more than once.
-- If you ever run it again after 211, run 211 again too.
--
-- Run AFTER this app update is live. It applies to the old and new sub portal
-- screens alike, whether or not the new portal is switched on.
--
-- 1. Crew logins no longer see money: work order amounts, invoices, payments,
--    lien waivers, bids, or notifications about them.
-- 2. Subcontractors no longer see draft work orders.
-- 3. Roles come from the team list (sub_portal_users) everywhere, matched
--    without regard to capital letters.
-- 4. A sub cannot add a McLoud staff address to their team list.
-- 5. Accept and decline only work on a work order that is waiting for it.
-- 6. A question on a bid no longer fails when the sub has no work order on
--    that job yet.
-- 7. The per sub bid statistics view obeys the reader's own access.
-- 8. Project numbers reach the sub portal, and bids carry their due date.
begin;

-- ── Who is asking ──────────────────────────────────────────────────────
create or replace function is_sub_portal_member(target_company_id uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from sub_portal_users
    where company_id = target_company_id and lower(trim(email)) = lower(trim(auth.jwt() ->> 'email'))
  );
$$;
grant execute on function is_sub_portal_member(uuid) to authenticated;

create or replace function is_sub_portal_admin(target_company_id uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from sub_portal_users
    where company_id = target_company_id and role = 'admin'
      and lower(trim(email)) = lower(trim(auth.jwt() ->> 'email'))
  );
$$;
revoke all on function is_sub_portal_admin(uuid) from public, anon;
grant execute on function is_sub_portal_admin(uuid) to authenticated, service_role;

-- Sign in addresses arrive in lower case, and several older functions compare
-- exactly. Store the team list that way from now on.
create or replace function trg_sub_portal_users_email()
returns trigger language plpgsql set search_path = public as $$
begin
  new.email := lower(trim(new.email));
  return new;
end;
$$;
drop trigger if exists trg_sub_portal_users_email on sub_portal_users;
create trigger trg_sub_portal_users_email before insert or update of email on sub_portal_users
  for each row execute function trg_sub_portal_users_email();

update sub_portal_users u set email = lower(trim(u.email))
where u.email <> lower(trim(u.email))
  and not exists (
    select 1 from sub_portal_users o
    where o.company_id = u.company_id and o.id <> u.id and lower(trim(o.email)) = lower(trim(u.email))
  );

-- A company whose only login was saved as crew because the contact and crew
-- addresses were the same would otherwise have nobody who can see money.
update sub_portal_users u set role = 'admin'
from companies c
where c.id = u.company_id
  and lower(trim(u.email)) = lower(trim(c.contact_email))
  and u.role = 'crew'
  and not exists (select 1 from sub_portal_users a where a.company_id = u.company_id and a.role = 'admin');

-- Text ids, because storage folder names are text and may not be ids at all.
create or replace function sub_can_see_work_order(target_id text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from work_orders wo
    where wo.id::text = target_id and wo.status <> 'draft' and is_sub_portal_member(wo.company_id)
  );
$$;
revoke all on function sub_can_see_work_order(text) from public, anon;
grant execute on function sub_can_see_work_order(text) to authenticated, service_role;

create or replace function sub_runs_work_order(target_id text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from work_orders wo
    where wo.id::text = target_id and wo.status <> 'draft' and is_sub_portal_admin(wo.company_id)
  );
$$;
revoke all on function sub_runs_work_order(text) from public, anon;
grant execute on function sub_runs_work_order(text) to authenticated, service_role;

-- ── Work orders ────────────────────────────────────────────────────────
-- The table itself is for Owner/Manager logins. Everyone on the team reads
-- through the view below, which blanks the money for crew.
drop policy if exists "Sub company can view own work orders" on work_orders;
create policy "Sub company can view own work orders" on work_orders for select using (
  status <> 'draft' and is_sub_portal_admin(company_id)
);

drop view if exists sub_work_orders;
create view sub_work_orders as
select
  wo.id, wo.job_id, wo.company_id, wo.trade, wo.description,
  case when m.admin or wo.status not in ('invoiced', 'paid') then wo.status else 'completed' end as status,
  wo.issued_at, wo.sent_at, wo.due_date, wo.included_scope_items, wo.created_at,
  wo.accepted_at, wo.declined_at, wo.decline_reason, wo.field_progress,
  case when m.admin then wo.sub_signature end as sub_signature,
  case when m.admin then wo.amount end as amount,
  case when m.admin then wo.invoiced_amount end as invoiced_amount,
  case when m.admin then wo.paid_at end as paid_at,
  case when m.admin then wo.sub_invoice_storage_path end as sub_invoice_storage_path,
  case when m.admin then wo.sub_invoice_filename end as sub_invoice_filename,
  case when m.admin then wo.sub_invoice_uploaded_at end as sub_invoice_uploaded_at,
  m.admin as viewer_is_admin,
  wo.status in ('accepted', 'completed') as progress_open
from work_orders wo
cross join lateral (select is_sub_portal_admin(wo.company_id) as admin) m
where wo.status <> 'draft' and is_sub_portal_member(wo.company_id);

-- Supabase grants everything on new views by default. This one runs with the
-- owner's rights, so it must be read only and closed to signed out visitors.
revoke all on sub_work_orders from public, anon, authenticated;
grant select on sub_work_orders to authenticated, service_role;

drop view if exists sub_visible_jobs;
create view sub_visible_jobs as
select distinct j.id, j.job_number, j.estimate_number, j.customer_name, j.job_type,
  j.project_address, j.stage, j.expected_close_date, j.scheduled_start_date, j.project_number
from jobs j
where exists (
  select 1 from work_orders wo
  where wo.job_id = j.id and wo.status <> 'draft' and is_sub_portal_member(wo.company_id)
);
revoke all on sub_visible_jobs from public, anon, authenticated;
grant select on sub_visible_jobs to authenticated, service_role;

create or replace function accept_work_order(target_work_order_id uuid, signature_payload jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  wo work_orders%rowtype;
begin
  select * into wo from work_orders where id = target_work_order_id for update;
  if wo.id is null or wo.company_id is null then raise exception 'Work order not found'; end if;
  if not is_sub_portal_admin(wo.company_id) then raise exception 'Not authorized to accept this work order'; end if;
  if wo.status <> 'issued' then raise exception 'This work order is not waiting to be accepted'; end if;
  update work_orders
  set status = 'accepted', accepted_at = now(), sub_signature = signature_payload, declined_at = null, decline_reason = null
  where id = target_work_order_id;
end;
$$;
grant execute on function accept_work_order(uuid, jsonb) to authenticated;

create or replace function decline_work_order(target_work_order_id uuid, reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  wo work_orders%rowtype;
begin
  select * into wo from work_orders where id = target_work_order_id for update;
  if wo.id is null or wo.company_id is null then raise exception 'Work order not found'; end if;
  if not is_sub_portal_admin(wo.company_id) then raise exception 'Not authorized to decline this work order'; end if;
  if wo.status <> 'issued' then raise exception 'This work order is not waiting to be accepted'; end if;
  update work_orders
  set status = 'declined', declined_at = now(), decline_reason = reason, accepted_at = null, sub_signature = null
  where id = target_work_order_id;
end;
$$;
grant execute on function decline_work_order(uuid, text) to authenticated;

create or replace function upload_sub_invoice(target_work_order_id uuid, storage_path text, invoice_filename text)
returns void language plpgsql security definer set search_path = public as $$
declare
  wo work_orders%rowtype;
begin
  select * into wo from work_orders w where w.id = target_work_order_id for update;
  if wo.id is null or wo.company_id is null or not is_sub_portal_admin(wo.company_id) then
    raise exception 'Not authorized';
  end if;
  if wo.status not in ('accepted', 'completed', 'invoiced') then
    raise exception 'An invoice can be uploaded once the work order is accepted';
  end if;
  if upload_sub_invoice.storage_path is null
     or upload_sub_invoice.storage_path not like 'invoices/' || target_work_order_id::text || '/%' then
    raise exception 'That file does not belong to this work order';
  end if;
  update work_orders w
  set sub_invoice_storage_path = upload_sub_invoice.storage_path,
      sub_invoice_filename = upload_sub_invoice.invoice_filename,
      sub_invoice_uploaded_at = now()
  where w.id = target_work_order_id;
end;
$$;
grant execute on function upload_sub_invoice(uuid, text, text) to authenticated;

-- ── Files and photos that hang off a work order ────────────────────────
drop policy if exists "Subcontractor can upload own invoice" on storage.objects;
create policy "Subcontractor can upload own invoice" on storage.objects for insert
  with check (
    bucket_id = 'subcontractor-docs'
    and (storage.foldername(name))[1] = 'invoices'
    and sub_runs_work_order((storage.foldername(name))[2])
  );

drop policy if exists "Subcontractor can view own invoice" on storage.objects;
create policy "Subcontractor can view own invoice" on storage.objects for select
  using (
    bucket_id = 'subcontractor-docs'
    and (storage.foldername(name))[1] = 'invoices'
    and sub_runs_work_order((storage.foldername(name))[2])
  );

drop policy if exists "Subcontractor can upload own work order photo" on storage.objects;
create policy "Subcontractor can upload own work order photo" on storage.objects for insert
  with check (
    bucket_id = 'subcontractor-docs'
    and (storage.foldername(name))[1] = 'progress-photos'
    and sub_can_see_work_order((storage.foldername(name))[2])
  );

drop policy if exists "Staff and sub can view work order photo files" on storage.objects;
create policy "Staff and sub can view work order photo files" on storage.objects for select
  using (
    bucket_id = 'subcontractor-docs'
    and (storage.foldername(name))[1] = 'progress-photos'
    and (is_admin() or sub_can_see_work_order((storage.foldername(name))[2]))
  );

drop policy if exists "Subcontractor can delete own work order photo file" on storage.objects;
create policy "Subcontractor can delete own work order photo file" on storage.objects for delete
  using (
    bucket_id = 'subcontractor-docs'
    and (storage.foldername(name))[1] = 'progress-photos'
    and sub_can_see_work_order((storage.foldername(name))[2])
  );

drop policy if exists "Sub can view own work order photos" on work_order_photos;
create policy "Sub can view own work order photos" on work_order_photos for select using (
  sub_can_see_work_order(work_order_id::text)
);

-- ── Money: lien waivers and bids ───────────────────────────────────────
drop policy if exists "Sub can view own lien waivers" on lien_waivers;
create policy "Sub can view own lien waivers" on lien_waivers
  for select using (direction = 'from_sub' and company_id is not null and is_sub_portal_admin(company_id));

drop policy if exists "Sub can view own rfp recipient row" on rfp_recipients;
create policy "Sub can view own rfp recipient row" on rfp_recipients for select using (
  is_sub_portal_admin(company_id)
);

drop view if exists sub_visible_rfps;
create view sub_visible_rfps as
select
  rr.id, rr.company_id, rr.rfp_id, rr.status, rr.sent_at, rr.first_viewed_at, rr.responded_at,
  rr.proposal_amount, rr.proposal_duration, rr.proposal_exclusions, rr.proposal_text, rr.proposal_files,
  r.title, r.description, r.job_id, r.photo_ids,
  j.job_number, j.estimate_number, j.customer_name, j.job_type, j.stage, j.project_address,
  r.expected_by, j.project_number
from rfp_recipients rr
join rfps r on r.id = rr.rfp_id
left join jobs j on j.id = r.job_id
where is_sub_portal_admin(rr.company_id);
revoke all on sub_visible_rfps from public, anon, authenticated;
grant select on sub_visible_rfps to authenticated, service_role;

-- ── Messages and notifications ─────────────────────────────────────────
drop policy if exists "Sub can view own company messages" on sub_messages;
create policy "Sub can view own company messages" on sub_messages for select using (
  is_sub_portal_member(company_id) and (rfp_recipient_id is null or is_sub_portal_admin(company_id))
);

create or replace function send_sub_message(
  target_company_id uuid,
  target_job_id uuid,
  message_in text,
  target_rfp_recipient_id uuid default null
)
returns void language plpgsql security definer set search_path = public as $$
declare
  caller_email text := auth.jwt() ->> 'email';
  company_name_text text;
  resolved_job_id uuid := target_job_id;
begin
  if not is_sub_portal_member(target_company_id) then raise exception 'Not authorized'; end if;
  if message_in is null or trim(message_in) = '' then raise exception 'Message cannot be empty'; end if;

  if target_rfp_recipient_id is not null then
    if not is_sub_portal_admin(target_company_id) or not exists (
      select 1 from rfp_recipients where id = target_rfp_recipient_id and company_id = target_company_id
    ) then
      raise exception 'That request is not visible to this company';
    end if;
    -- The job comes from the bid itself, which the company was invited to.
    select r.job_id into resolved_job_id from rfps r
    join rfp_recipients rr on rr.rfp_id = r.id
    where rr.id = target_rfp_recipient_id;
  elsif resolved_job_id is not null and not exists (select 1 from sub_visible_jobs where id = resolved_job_id) then
    raise exception 'That job is not visible to this company';
  end if;

  insert into sub_messages (company_id, job_id, sender, sender_email, message, rfp_recipient_id)
  values (target_company_id, resolved_job_id, 'sub', caller_email, trim(message_in), target_rfp_recipient_id);

  select company_name into company_name_text from companies where id = target_company_id;
  insert into notifications (message, job_id)
  values (coalesce(company_name_text, 'A subcontractor') || ': ' || left(trim(message_in), 140), resolved_job_id);
end;
$$;
grant execute on function send_sub_message(uuid, uuid, text, uuid) to authenticated;

create or replace function mark_staff_messages_read(target_company_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_sub_portal_member(target_company_id) then raise exception 'Not authorized'; end if;
  update sub_messages set read_at = now()
  where company_id = target_company_id and sender = 'staff' and read_at is null
    and (rfp_recipient_id is null or is_sub_portal_admin(target_company_id));
end;
$$;
grant execute on function mark_staff_messages_read(uuid) to authenticated;

-- Crew see schedule, punch list and message notices only. Anything new is
-- Owner/Manager only until it is added here.
create or replace function sub_notification_visible(target_company_id uuid, category_in text)
returns boolean language sql security definer set search_path = public stable as $$
  select is_sub_portal_admin(target_company_id)
    or (is_sub_portal_member(target_company_id)
        and category_in in ('message', 'schedule_change', 'punch_assigned', 'punch_final', 'punch_schedule_request', 'punch_update'));
$$;
revoke all on function sub_notification_visible(uuid, text) from public, anon;
grant execute on function sub_notification_visible(uuid, text) to authenticated, service_role;

drop policy if exists "Subs can view their own portal notifications" on portal_notifications;
create policy "Subs can view their own portal notifications" on portal_notifications
  for select using (recipient_kind = 'subcontractor' and sub_notification_visible(company_id, category));

drop policy if exists "Subs can mark their own portal notifications read" on portal_notifications;
create policy "Subs can mark their own portal notifications read" on portal_notifications
  for update using (recipient_kind = 'subcontractor' and sub_notification_visible(company_id, category))
  with check (recipient_kind = 'subcontractor' and sub_notification_visible(company_id, category));

create or replace function mark_sub_notifications_read(target_company_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_sub_portal_member(target_company_id) then raise exception 'Not authorized'; end if;
  update portal_notifications set read_at = now()
  where recipient_kind = 'subcontractor' and company_id = target_company_id and read_at is null
    and sub_notification_visible(company_id, category);
end;
$$;
grant execute on function mark_sub_notifications_read(uuid) to authenticated;

-- ── The team list ──────────────────────────────────────────────────────
create or replace function is_staff_login_email(email_in text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from staff_users s where lower(trim(s.email)) = lower(trim(email_in)))
      or exists (select 1 from auth.users u where lower(u.email) = lower(trim(email_in)) and u.raw_app_meta_data ->> 'role' is not null);
$$;
revoke all on function is_staff_login_email(text) from public, anon, authenticated;

create or replace function add_sub_portal_user(target_company_id uuid, new_email text, new_role text)
returns void language plpgsql security definer set search_path = public as $$
declare
  clean text := lower(trim(new_email));
begin
  if new_role not in ('admin', 'crew') then raise exception 'Invalid role'; end if;
  if not is_sub_portal_admin(target_company_id) then raise exception 'Not authorized to manage this roster'; end if;
  if clean is null or clean !~ '^[^@\s*%]+@[^@\s*%]+\.[^@\s*%]+$' then raise exception 'Enter a valid email address'; end if;
  if is_staff_login_email(clean) then raise exception 'That email can''t be added to a subcontractor team'; end if;
  if new_role = 'crew'
     and exists (select 1 from sub_portal_users where company_id = target_company_id and lower(email) = clean and role = 'admin')
     and (select count(*) from sub_portal_users where company_id = target_company_id and role = 'admin') <= 1 then
    raise exception 'Every subcontractor needs at least one Owner/Manager login. Add another before changing this one.';
  end if;
  update sub_portal_users set role = new_role, invited_at = coalesce(invited_at, now())
  where company_id = target_company_id and lower(email) = clean;
  if not found then
    insert into sub_portal_users (company_id, email, role, invited_at) values (target_company_id, clean, new_role, now());
  end if;
end;
$$;
grant execute on function add_sub_portal_user(uuid, text, text) to authenticated;

create or replace function remove_sub_portal_user(target_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  row_company uuid;
  row_role text;
begin
  select company_id, role into row_company, row_role from sub_portal_users where id = target_id;
  if row_company is null then raise exception 'User not found'; end if;
  if not is_sub_portal_admin(row_company) then raise exception 'Not authorized to manage this roster'; end if;
  if row_role = 'admin' and (select count(*) from sub_portal_users where company_id = row_company and role = 'admin') <= 1 then
    raise exception 'Every subcontractor needs at least one Owner/Manager login. Add another before removing this one.';
  end if;
  delete from sub_portal_users where id = target_id;
end;
$$;
grant execute on function remove_sub_portal_user(uuid) to authenticated;

alter view sub_rfp_stats set (security_invoker = true);

commit;
