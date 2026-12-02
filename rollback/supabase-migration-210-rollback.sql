-- Undoes 210. Run 211's rollback first if 211 was run.
-- Team list rows that 210 lower cased or promoted to Owner/Manager are left as they are.
begin;


create or replace function is_sub_portal_member(target_company_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from sub_portal_users
    where company_id = target_company_id and email = auth.jwt()->>'email'
  );
$$;

drop policy if exists "Sub company can view own work orders" on work_orders;
create policy "Sub company can view own work orders" on work_orders for select using (
  is_sub_portal_member(company_id)
);


drop view if exists sub_work_orders;

drop view if exists sub_visible_jobs;
create view sub_visible_jobs as
select distinct j.id, j.job_number, j.estimate_number, j.customer_name, j.job_type,
  j.project_address, j.stage, j.expected_close_date, j.scheduled_start_date
from jobs j
where exists (
  select 1 from work_orders wo
  where wo.job_id = j.id and is_sub_portal_member(wo.company_id)
);
grant select on sub_visible_jobs to authenticated;

create or replace function accept_work_order(target_work_order_id uuid, signature_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_email text := auth.jwt()->>'email';
  wo_company_id uuid;
begin
  select company_id into wo_company_id from work_orders where id = target_work_order_id;
  if wo_company_id is null then
    raise exception 'Work order not found';
  end if;
  if not exists (select 1 from sub_portal_users where company_id = wo_company_id and email = caller_email and role = 'admin') then
    raise exception 'Not authorized to accept this work order';
  end if;
  update work_orders
  set status = 'accepted', accepted_at = now(), sub_signature = signature_payload, declined_at = null, decline_reason = null
  where id = target_work_order_id;
end;
$$;

create or replace function decline_work_order(target_work_order_id uuid, reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_email text := auth.jwt()->>'email';
  wo_company_id uuid;
begin
  select company_id into wo_company_id from work_orders where id = target_work_order_id;
  if wo_company_id is null then
    raise exception 'Work order not found';
  end if;
  if not exists (select 1 from sub_portal_users where company_id = wo_company_id and email = caller_email and role = 'admin') then
    raise exception 'Not authorized to decline this work order';
  end if;
  update work_orders
  set status = 'declined', declined_at = now(), decline_reason = reason, accepted_at = null, sub_signature = null
  where id = target_work_order_id;
end;
$$;

create or replace function upload_sub_invoice(target_work_order_id uuid, storage_path text, invoice_filename text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_email text := auth.jwt()->>'email';
  is_authorized boolean;
begin
  select exists (
    select 1 from work_orders wo
    join companies c on c.id = wo.company_id
    where wo.id = target_work_order_id and c.contact_email = caller_email
  ) into is_authorized;

  if not is_authorized then
    raise exception 'Not authorized';
  end if;

  update work_orders
  set sub_invoice_storage_path = storage_path,
      sub_invoice_filename = invoice_filename,
      sub_invoice_uploaded_at = now()
  where id = target_work_order_id;
end;
$$;

drop policy if exists "Subcontractor can upload own invoice" on storage.objects;
create policy "Subcontractor can upload own invoice" on storage.objects for insert
  with check (
    bucket_id = 'subcontractor-docs'
    and (storage.foldername(name))[1] = 'invoices'
    and exists (
      select 1 from work_orders wo
      join companies c on c.id = wo.company_id
      where wo.id::text = (storage.foldername(name))[2]
        and c.contact_email = auth.jwt()->>'email'
    )
  );


drop policy if exists "Subcontractor can view own invoice" on storage.objects;
create policy "Subcontractor can view own invoice" on storage.objects for select
  using (
    bucket_id = 'subcontractor-docs'
    and (storage.foldername(name))[1] = 'invoices'
    and exists (
      select 1 from work_orders wo
      join companies c on c.id = wo.company_id
      where wo.id::text = (storage.foldername(name))[2]
        and (c.contact_email = auth.jwt()->>'email' or c.crew_email = auth.jwt()->>'email')
    )
  );


drop policy if exists "Subcontractor can upload own work order photo" on storage.objects;
create policy "Subcontractor can upload own work order photo" on storage.objects for insert
  with check (
    bucket_id = 'subcontractor-docs'
    and (storage.foldername(name))[1] = 'progress-photos'
    and exists (
      select 1 from work_orders wo
      where wo.id::text = (storage.foldername(name))[2] and is_sub_portal_member(wo.company_id)
    )
  );


drop policy if exists "Staff and sub can view work order photo files" on storage.objects;
create policy "Staff and sub can view work order photo files" on storage.objects for select
  using (
    bucket_id = 'subcontractor-docs'
    and (storage.foldername(name))[1] = 'progress-photos'
    and (
      is_admin()
      or exists (
        select 1 from work_orders wo
        where wo.id::text = (storage.foldername(name))[2] and is_sub_portal_member(wo.company_id)
      )
    )
  );


drop policy if exists "Subcontractor can delete own work order photo file" on storage.objects;
create policy "Subcontractor can delete own work order photo file" on storage.objects for delete
  using (
    bucket_id = 'subcontractor-docs'
    and (storage.foldername(name))[1] = 'progress-photos'
    and exists (
      select 1 from work_orders wo
      where wo.id::text = (storage.foldername(name))[2] and is_sub_portal_member(wo.company_id)
    )
  );


drop policy if exists "Sub can view own work order photos" on work_order_photos;
create policy "Sub can view own work order photos" on work_order_photos for select using (
  exists (select 1 from work_orders wo where wo.id = work_order_photos.work_order_id and is_sub_portal_member(wo.company_id))
);


drop policy if exists "Sub can view own lien waivers" on lien_waivers;
create policy "Sub can view own lien waivers" on lien_waivers
  for select using (direction = 'from_sub' and company_id is not null and is_sub_portal_member(company_id));


drop policy if exists "Sub can view own rfp recipient row" on rfp_recipients;
create policy "Sub can view own rfp recipient row" on rfp_recipients for select using (
  is_sub_portal_member(company_id)
);


drop view if exists sub_visible_rfps;

create or replace view sub_visible_rfps as
select
  rr.id, rr.company_id, rr.rfp_id, rr.status, rr.sent_at, rr.first_viewed_at, rr.responded_at,
  rr.proposal_amount, rr.proposal_duration, rr.proposal_exclusions, rr.proposal_text, rr.proposal_files,
  r.title, r.description, r.job_id, r.photo_ids,
  j.job_number, j.estimate_number, j.customer_name, j.job_type, j.stage, j.project_address
from rfp_recipients rr
join rfps r on r.id = rr.rfp_id
left join jobs j on j.id = r.job_id
where is_sub_portal_member(rr.company_id);
grant select on sub_visible_rfps to authenticated;

drop policy if exists "Sub can view own company messages" on sub_messages;
create policy "Sub can view own company messages" on sub_messages for select using (
  is_sub_portal_member(company_id)
);


create or replace function send_sub_message(
  target_company_id uuid,
  target_job_id uuid,
  message_in text,
  target_rfp_recipient_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_email text := auth.jwt()->>'email';
  company_name_text text;
  resolved_job_id uuid := target_job_id;
begin
  if not is_sub_portal_member(target_company_id) then
    raise exception 'Not authorized';
  end if;
  if message_in is null or trim(message_in) = '' then
    raise exception 'Message cannot be empty';
  end if;

  if target_rfp_recipient_id is not null then
    if not exists (
      select 1 from rfp_recipients
      where id = target_rfp_recipient_id and company_id = target_company_id
    ) then
      raise exception 'That request is not visible to this company';
    end if;
    if resolved_job_id is null then
      select r.job_id into resolved_job_id from rfps r
      join rfp_recipients rr on rr.rfp_id = r.id
      where rr.id = target_rfp_recipient_id;
    end if;
  end if;

  if resolved_job_id is not null and not exists (select 1 from sub_visible_jobs where id = resolved_job_id) then
    raise exception 'That job is not visible to this company';
  end if;

  insert into sub_messages (company_id, job_id, sender, sender_email, message, rfp_recipient_id)
  values (target_company_id, resolved_job_id, 'sub', caller_email, trim(message_in), target_rfp_recipient_id);

  select company_name into company_name_text from companies where id = target_company_id;
  insert into notifications (message, job_id)
  values (coalesce(company_name_text, 'A subcontractor') || ': ' || left(trim(message_in), 140), resolved_job_id);
end;
$$;

create or replace function mark_staff_messages_read(target_company_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_sub_portal_member(target_company_id) then
    raise exception 'Not authorized';
  end if;
  update sub_messages set read_at = now()
  where company_id = target_company_id and sender = 'staff' and read_at is null;
end;
$$;

drop policy if exists "Subs can view their own portal notifications" on portal_notifications;
create policy "Subs can view their own portal notifications" on portal_notifications
  for select using (recipient_kind = 'subcontractor' and is_sub_portal_member(company_id));


drop policy if exists "Subs can mark their own portal notifications read" on portal_notifications;
create policy "Subs can mark their own portal notifications read" on portal_notifications
  for update using (recipient_kind = 'subcontractor' and is_sub_portal_member(company_id))
  with check (recipient_kind = 'subcontractor' and is_sub_portal_member(company_id));


create or replace function mark_sub_notifications_read(target_company_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_sub_portal_member(target_company_id) then
    raise exception 'Not authorized';
  end if;
  update portal_notifications set read_at = now()
  where recipient_kind = 'subcontractor' and company_id = target_company_id and read_at is null;
end;
$$;

create or replace function add_sub_portal_user(target_company_id uuid, new_email text, new_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_email text := auth.jwt()->>'email';
begin
  if new_role not in ('admin', 'crew') then
    raise exception 'Invalid role';
  end if;
  if not exists (select 1 from sub_portal_users where company_id = target_company_id and email = caller_email and role = 'admin') then
    raise exception 'Not authorized to manage this roster';
  end if;
  insert into sub_portal_users (company_id, email, role, invited_at)
  values (target_company_id, lower(trim(new_email)), new_role, now())
  on conflict (company_id, email) do update set role = excluded.role, invited_at = coalesce(sub_portal_users.invited_at, excluded.invited_at);
end;
$$;

create or replace function remove_sub_portal_user(target_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_email text := auth.jwt()->>'email';
  target_company_id uuid;
  target_role text;
  admin_count int;
begin
  select company_id, role into target_company_id, target_role from sub_portal_users where id = target_id;
  if target_company_id is null then
    raise exception 'User not found';
  end if;
  if not exists (select 1 from sub_portal_users where company_id = target_company_id and email = caller_email and role = 'admin') then
    raise exception 'Not authorized to manage this roster';
  end if;
  if target_role = 'admin' then
    select count(*) into admin_count from sub_portal_users where company_id = target_company_id and role = 'admin';
    if admin_count <= 1 then
      raise exception 'Every subcontractor needs at least one Owner/Manager login — add another before removing this one.';
    end if;
  end if;
  delete from sub_portal_users where id = target_id;
end;
$$;

drop function if exists sub_notification_visible(uuid, text);
drop function if exists sub_can_see_work_order(text);
drop function if exists sub_runs_work_order(text);
drop function if exists is_sub_portal_admin(uuid);
drop function if exists is_staff_login_email(text);
drop trigger if exists trg_sub_portal_users_email on sub_portal_users;
drop function if exists trg_sub_portal_users_email();
alter view sub_rfp_stats reset (security_invoker);

commit;
