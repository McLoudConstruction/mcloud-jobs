-- 198: the switch for the new layout, each person's own preference,
-- "Not now" on suggested next steps, and walkthrough capture. Off until someone turns it on. Additive and
-- safe to run more than once.
begin;

alter table app_settings add column if not exists feature_new_layout boolean not null default false;

-- new_layout empty means "follow the company switch".
create table if not exists staff_preferences (
  user_id uuid primary key,
  new_layout boolean,
  big_targets boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table staff_preferences enable row level security;
drop policy if exists "Staff manage their own preferences" on staff_preferences;
create policy "Staff manage their own preferences" on staff_preferences for all
  using (is_admin() and user_id = auth.uid()) with check (is_admin() and user_id = auth.uid());

create table if not exists job_snoozes (
  job_id uuid not null references jobs(id) on delete cascade,
  rule_key text not null check (length(rule_key) between 1 and 60),
  until date not null,
  created_by text,
  created_at timestamptz not null default now(),
  primary key (job_id, rule_key)
);
alter table job_snoozes enable row level security;
drop policy if exists "Admin full access to job_snoozes" on job_snoozes;
create policy "Admin full access to job_snoozes" on job_snoozes for all
  using (is_admin()) with check (is_admin());

-- What was captured on a walkthrough, so it can be picked up on another device.
create table if not exists job_walkthroughs (
  job_id uuid primary key references jobs(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table job_walkthroughs enable row level security;
drop policy if exists "Admin full access to job_walkthroughs" on job_walkthroughs;
create policy "Admin full access to job_walkthroughs" on job_walkthroughs for all
  using (is_admin()) with check (is_admin());

commit;
