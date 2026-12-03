-- Run in Supabase SQL Editor after migration 187. Safe to re-run.
-- Rollback: database/rollbacks/rollback-188-estimate-conversations.sql
--
-- Questions on a line, Choice or Option; view and comment links for family;
-- what the customer looked at; and bookkeeping for two new emails.

-- ─── Questions about one item ───────────────────────────────────────────
alter table job_questions add column if not exists context_kind text;
alter table job_questions add column if not exists context_id text;
alter table job_questions add column if not exists context_label text;
alter table job_questions add column if not exists author_name text;
alter table job_questions add column if not exists share_link_id uuid references share_links(id) on delete set null;

alter table job_questions drop constraint if exists job_questions_context_check;
alter table job_questions add constraint job_questions_context_check check (
  (context_kind is null or context_kind in ('line', 'choice', 'option'))
  and length(coalesce(context_id, '')) <= 80
  and length(coalesce(context_label, '')) <= 200
  and length(coalesce(author_name, '')) <= 80
);

-- A signed in customer can only write as themselves.
create or replace function trg_guard_customer_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not coalesce(is_admin(), false) then
    new.sender := 'customer';
    new.share_link_id := null;
    new.author_name := null;
    new.response := null;
    new.responded_at := null;
    new.read_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists job_questions_guard on job_questions;
create trigger job_questions_guard
  before insert on job_questions
  for each row execute function trg_guard_customer_message();

create or replace function notify_staff_on_customer_question()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_number text;
  v_customer text;
  v_who text;
begin
  if new.sender = 'customer' then
    select coalesce(project_number, job_number, estimate_number, ''), customer_name into v_number, v_customer from jobs where id = new.job_id;
    v_who := coalesce(v_customer, 'A customer');
    if new.share_link_id is not null then
      v_who := coalesce(new.author_name, 'Someone') || ' (family link for ' || v_who || ')';
    end if;
    insert into notifications (message, job_id, owner_notify)
    values (
      format('%s sent a message on Job #%s%s: "%s"', v_who, v_number,
        case when new.context_label is not null then ' about "' || left(new.context_label, 60) || '"' else '' end,
        left(trim(new.message), 140)),
      new.job_id,
      true
    );
  end if;
  return new;
end;
$$;

-- ─── Family links ───────────────────────────────────────────────────────
-- A separate kind: view and comment only. The existing estimate link is
-- unchanged and still cannot comment.
alter table share_links drop constraint if exists share_links_kind_check;
alter table share_links add constraint share_links_kind_check check (kind in ('proposal', 'photo_folder', 'family'));

-- ─── What was looked at ─────────────────────────────────────────────────
create table if not exists estimate_engagement_events (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  proposal_id uuid references proposals(id) on delete cascade,
  viewer text not null check (viewer in ('customer', 'family', 'link')),
  share_link_id uuid references share_links(id) on delete set null,
  session_key text not null check (length(session_key) <= 60),
  event text not null check (event in ('open', 'choice_time', 'item_click', 'download')),
  item_kind text check (length(item_kind) <= 20),
  item_id text check (length(item_id) <= 80),
  item_label text check (length(item_label) <= 200),
  seconds integer check (seconds between 0 and 3600),
  created_at timestamptz not null default now()
);
create index if not exists estimate_engagement_job_idx on estimate_engagement_events (job_id, created_at desc);
alter table estimate_engagement_events enable row level security;
drop policy if exists "Admin can read engagement" on estimate_engagement_events;
create policy "Admin can read engagement" on estimate_engagement_events for select using (is_admin());
drop policy if exists "Admin can clear engagement" on estimate_engagement_events;
create policy "Admin can clear engagement" on estimate_engagement_events for delete using (is_admin());
-- Customers can only add rows for their own project, and cannot read them.
-- Link visitors are recorded by the server.
drop policy if exists "Customers can record their own viewing" on estimate_engagement_events;
create policy "Customers can record their own viewing" on estimate_engagement_events for insert
  with check (viewer = 'customer' and share_link_id is null and not coalesce(is_admin(), false) and has_job_portal_access(job_id));

-- ─── Email bookkeeping ──────────────────────────────────────────────────
alter table payments add column if not exists receipt_sent_at timestamptz;
alter table jobs add column if not exists estimate_expiry_reminded_for date;

-- ─── Ten minute calls booked from an estimate ───────────────────────────
alter table consult_bookings add column if not exists job_id uuid references jobs(id) on delete cascade;
alter table consult_bookings add column if not exists note text;
