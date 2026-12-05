-- 226: web push. One row per device that turned notifications on, for staff and
-- subcontractor logins. Safe to run more than once.
begin;

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  audience text not null check (audience in ('staff', 'sub')),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_audience_email_idx on push_subscriptions(audience, email);

-- No policies: only the server (service role) reads or writes this table, after
-- checking who is signed in.
alter table push_subscriptions enable row level security;
revoke all on push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on push_subscriptions to service_role;

commit;
