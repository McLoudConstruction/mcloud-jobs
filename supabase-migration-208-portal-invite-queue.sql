-- 208: the portal invite waits until 8 a.m. the day after a customer signs.
-- Additive and safe to run more than once.
-- Rollback: rollback/supabase-migration-208-rollback.sql
begin;

create table if not exists portal_invite_queue (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  email text not null,
  name text,
  send_at timestamptz not null,
  sent_at timestamptz,
  cancelled_at timestamptz,
  claimed_at timestamptz,
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  unique (job_id, email)
);

alter table portal_invite_queue enable row level security;
drop policy if exists "Staff manage queued portal invites" on portal_invite_queue;
create policy "Staff manage queued portal invites" on portal_invite_queue
  for all using (is_admin()) with check (is_admin());
revoke all on portal_invite_queue from anon;
grant select, insert, update, delete on portal_invite_queue to authenticated, service_role;

commit;
