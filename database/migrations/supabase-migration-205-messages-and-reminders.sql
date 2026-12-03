-- Portal v3: messages pinned to the thing they are about, a customer-side
-- "seen" marker, selection reminders, and one review email. Safe to re-run.

-- 1. Questions can be about more than a line, choice or option.
alter table job_questions drop constraint if exists job_questions_context_check;
alter table job_questions add constraint job_questions_context_check check (
  (context_kind is null or context_kind in ('line', 'choice', 'option', 'update', 'invoice', 'change_order', 'selection', 'issue'))
  and length(coalesce(context_id, '')) <= 80
  and length(coalesce(context_label, '')) <= 200
  and length(coalesce(author_name, '')) <= 80
);

-- 2. read_at on job_questions means "the office has seen it", so a message
-- from the office never gets one. The customer's own marker is separate.
alter table job_questions add column if not exists customer_read_at timestamptz;
update job_questions set customer_read_at = created_at where sender = 'admin' and customer_read_at is null;

create or replace function mark_messages_seen(target_job_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce(has_job_portal_access(target_job_id), false) then raise exception 'Not authorized'; end if;
  update job_questions set customer_read_at = now()
  where job_id = target_job_id and sender = 'admin' and customer_read_at is null;
end;
$$;
grant execute on function mark_messages_seen(uuid) to authenticated;

-- 3. Selection reminders: 2 days before the deadline and the morning of, never more than 3.
alter table material_selections
  add column if not exists reminders_sent integer not null default 0,
  add column if not exists last_reminder_on date;

-- 4. One review request after closeout, no reminder email.
alter table app_settings alter column review_reminder_days set default 0;
update app_settings set review_reminder_days = 0;
