-- 227: what happened to an email after it was sent (Resend webhook), and an
-- alert the first time a customer opens an estimate. Run after 226. Safe to run
-- more than once.
begin;

create table if not exists email_deliveries (
  provider_message_id text primary key,
  to_email text not null,
  subject text,
  category text,
  job_id uuid references jobs(id) on delete set null,
  internal boolean not null default false, -- an alert to the office itself
  status text not null default 'sent' check (status in ('sent', 'delayed', 'delivered', 'bounced', 'failed', 'suppressed', 'complained')),
  detail text,
  status_at timestamptz,
  created_at timestamptz not null default now()
);
alter table email_deliveries enable row level security;
drop policy if exists "Admin can read email deliveries" on email_deliveries;
create policy "Admin can read email deliveries" on email_deliveries for select using (is_admin());
revoke all on email_deliveries from public, anon, authenticated;
grant select on email_deliveries to authenticated;
grant select, insert, update, delete on email_deliveries to service_role;

alter table communications_log add column if not exists provider_message_id text;

-- Applies one event from Resend. Events can repeat and arrive out of order, so
-- a status only ever moves forward, and each problem is reported once.
create or replace function record_email_event(message_id_in text, status_in text, detail_in text, recipients_in text[], block_in boolean, at_in timestamptz)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  d email_deliveries%rowtype;
  ranks constant jsonb := '{"sent":0,"delayed":1,"delivered":2,"bounced":3,"failed":3,"suppressed":3,"complained":4}';
  mine text[];
  hit text[];
  office text;
  addr text;
  what text;
begin
  if not ranks ? status_in then return 'ignored'; end if;
  select * into d from email_deliveries where provider_message_id = message_id_in for update;
  if not found then return 'unknown'; end if;

  -- Only the people the email was addressed to count. A problem with the
  -- office's copy says nothing about the customer.
  select coalesce(array_agg(lower(btrim(x))), '{}') into mine from unnest(string_to_array(d.to_email, ',')) x;
  select coalesce(array_agg(lower(btrim(coalesce(substring(x from '<([^>]+)>'), x)))), '{}') into hit from unnest(coalesce(recipients_in, '{}')) x;
  if cardinality(hit) > 0 then
    select coalesce(array_agg(x), '{}') into hit from unnest(hit) x where x = any(mine);
    if cardinality(hit) = 0 then return 'ignored'; end if;
  else
    hit := mine;
  end if;

  if (ranks ->> status_in)::int <= (ranks ->> d.status)::int then return 'ignored'; end if;
  update email_deliveries set status = status_in, detail = left(detail_in, 500), status_at = coalesce(at_in, now())
  where provider_message_id = message_id_in;

  if block_in and status_in in ('bounced', 'complained') then
    foreach addr in array hit loop
      perform _outreach_stop(addr, status_in, null);
    end loop;
  end if;

  if status_in in ('bounced', 'failed', 'suppressed', 'complained') then
    select lower(btrim(coalesce(notification_email, ''))) into office from app_settings where id = 1;
    what := case status_in
      when 'bounced' then 'bounced'
      when 'complained' then 'was marked as spam'
      when 'suppressed' then 'was blocked by Resend'
      else 'failed to send' end;
    -- A problem with mail to the office stays on the bell, so an alert can
    -- never set off another alert.
    insert into notifications (message, job_id, owner_notify)
    values (
      format('Email to %s %s: "%s"', array_to_string(hit, ', '), what, left(coalesce(d.subject, 'no subject'), 120)),
      d.job_id,
      not (d.internal or coalesce(office, '') = any(hit))
    );
  end if;
  return 'updated';
end;
$$;
revoke all on function record_email_event(text, text, text, text[], boolean, timestamptz) from public, anon, authenticated;
grant execute on function record_email_event(text, text, text, text[], boolean, timestamptz) to service_role;

-- ── First time a customer opens an estimate ────────────────────────────
create table if not exists estimate_first_views (
  job_id uuid not null references jobs(id) on delete cascade,
  proposal_key text not null, -- proposal id, or 'job' for the job's own estimate
  viewed_at timestamptz not null default now(),
  primary key (job_id, proposal_key)
);
alter table estimate_first_views enable row level security;
revoke all on estimate_first_views from public, anon, authenticated;

-- Estimates already opened do not raise an alert now.
insert into estimate_first_views (job_id, proposal_key, viewed_at)
select job_id, coalesce(proposal_id::text, 'job'), min(created_at)
from estimate_engagement_events
where event = 'open' and viewer in ('customer', 'link')
group by 1, 2
on conflict do nothing;

create or replace function notify_staff_on_first_estimate_view()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_number text;
  v_customer text;
begin
  -- Family links are not the customer.
  if new.event <> 'open' or new.viewer not in ('customer', 'link') then return new; end if;
  begin
    insert into estimate_first_views (job_id, proposal_key)
    values (new.job_id, coalesce(new.proposal_id::text, 'job'))
    on conflict do nothing;
    if found then
      select coalesce(project_number, job_number, estimate_number, ''), customer_name into v_number, v_customer from jobs where id = new.job_id;
      insert into notifications (message, job_id, owner_notify)
      values (format('%s opened the estimate for Job #%s for the first time.', coalesce(v_customer, 'The customer'), v_number), new.job_id, true);
    end if;
  exception when others then
    raise warning 'First view alert skipped: %', sqlerrm;
  end;
  return new;
end;
$$;
drop trigger if exists estimate_first_view_notify on estimate_engagement_events;
create trigger estimate_first_view_notify
  after insert on estimate_engagement_events
  for each row execute function notify_staff_on_first_estimate_view();

commit;
