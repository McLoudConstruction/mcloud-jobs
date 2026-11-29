-- Rollback for migration 188. Deploy the previous app code first.
-- Messages are kept; only the new columns and tables are removed. Family
-- links are turned off.

drop trigger if exists job_questions_guard on job_questions;
drop function if exists trg_guard_customer_message();

create or replace function notify_staff_on_customer_question()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job_number text;
  v_customer_name text;
begin
  if new.sender = 'customer' then
    select coalesce(job_number, estimate_number, ''), customer_name into v_job_number, v_customer_name from jobs where id = new.job_id;
    insert into notifications (message, job_id, owner_notify)
    values (
      format('%s sent a message on Job #%s: "%s"', coalesce(v_customer_name, 'A customer'), v_job_number, left(trim(new.message), 140)),
      new.job_id,
      true
    );
  end if;
  return new;
end;
$$;

alter table job_questions drop constraint if exists job_questions_context_check;
alter table job_questions drop column if exists context_kind;
alter table job_questions drop column if exists context_id;
alter table job_questions drop column if exists context_label;
alter table job_questions drop column if exists author_name;
alter table job_questions drop column if exists share_link_id;

drop table if exists estimate_engagement_events;

delete from share_links where kind = 'family';
alter table share_links drop constraint if exists share_links_kind_check;
alter table share_links add constraint share_links_kind_check check (kind in ('proposal', 'photo_folder'));

alter table payments drop column if exists receipt_sent_at;
alter table jobs drop column if exists estimate_expiry_reminded_for;

delete from consult_bookings where source = 'estimate_call';
alter table consult_bookings drop column if exists job_id;
alter table consult_bookings drop column if exists note;
