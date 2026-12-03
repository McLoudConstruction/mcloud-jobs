-- Rolls back migration 201. Restores the migration 121 version of decline_change_order.
drop function if exists approve_change_order(uuid, text, boolean, numeric);
drop table if exists change_order_approvals;
drop function if exists trg_change_order_approvals_append_only();
create or replace function decline_change_order(target_co_id uuid, reason_in text)
returns void language plpgsql security definer set search_path = public as $$
declare co_job_id uuid; co_signed boolean;
begin
  select job_id, (co_signatures ? 'owner') into co_job_id, co_signed from change_orders where id = target_co_id;
  if co_job_id is null or not has_job_portal_access(co_job_id) then raise exception 'Not authorized'; end if;
  if co_signed then raise exception 'This change order has already been signed and can no longer be declined'; end if;
  update change_orders set declined_at = now(), decline_reason = reason_in where id = target_co_id;
end; $$;
alter table change_orders drop column if exists is_mandatory, drop column if exists work_stopped,
  drop column if exists approved_at, drop column if exists approved_by_name,
  drop column if exists approval_reminders_sent, drop column if exists approval_last_reminder_at;
