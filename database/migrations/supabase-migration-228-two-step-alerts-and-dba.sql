-- 228: backup codes for two step verification, alert emails when a staff
-- password or two step setting changes, and a DBA name in company details.
-- Run before the app update that uses it. Safe to run more than once.
begin;

-- ── DBA name ───────────────────────────────────────────────────────────
alter table app_settings add column if not exists company_dba text default 'McLoud Construction';

create or replace function app_settings_for_viewer()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when coalesce(is_admin(), false) then to_jsonb(s)
    else (
      select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
      from jsonb_each(to_jsonb(s)) e
      where e.key = any (array[
        'id', 'updated_at',
        'logo_url', 'watermark_logo_url', 'brand_color', 'header_text_color', 'font_choice',
        'color_bg', 'color_heading', 'color_section_heading', 'color_accent', 'color_panel', 'color_header',
        'logo_size_desktop', 'logo_size_mobile', 'portal_logo_size_desktop', 'portal_logo_size_mobile',
        'sidebar_inactive_text', 'sidebar_active_bg', 'sidebar_active_text',
        'signout_bg', 'signout_text', 'signout_hover_bg',
        'company_legal_name', 'company_dba', 'company_address', 'company_phone', 'company_email', 'company_website',
        'timezone', 'photo_file_prefix', 'blackout_notice_days', 'welcome_video_url',
        'estimate_warranty_text', 'warranty_default_months', 'default_estimate_valid_days',
        'default_payment_terms_residential', 'default_payment_terms_commercial'
      ])
    )
  end
  from app_settings s
  where s.id = 1
$$;
revoke all on function app_settings_for_viewer() from public, anon;
grant execute on function app_settings_for_viewer() to authenticated, service_role;

-- ── Backup codes ───────────────────────────────────────────────────────
-- Only a hash is kept. No policies: only the server reads or writes this.
create table if not exists staff_backup_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create index if not exists staff_backup_codes_user_idx on staff_backup_codes(user_id);
alter table staff_backup_codes enable row level security;
revoke all on staff_backup_codes from public, anon, authenticated;
grant select, insert, update, delete on staff_backup_codes to service_role;

-- ── Security alerts ────────────────────────────────────────────────────
-- Recorded by the database, so a change made without the app's screens is
-- reported too. No foreign key: the record outlives the login.
create table if not exists security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null check (kind in ('password_changed', 'email_changed', 'app_added', 'app_removed')),
  email text not null,
  happened_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  attempts int not null default 0
);
create index if not exists security_events_unsent_idx on security_events(happened_at) where sent_at is null;
alter table security_events enable row level security;
revoke all on security_events from public, anon, authenticated;
grant select, insert, update, delete on security_events to service_role;

-- Nothing here may ever stop a sign in or a password change, so every failure
-- is swallowed with a warning.
create or replace function record_staff_security_event(user_id_in uuid, kind_in text, email_in text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
begin
  select coalesce(email_in, u.email) into v_email
  from staff_users s join auth.users u on u.id = s.id
  where s.id = user_id_in;
  if v_email is null then return; end if;
  insert into security_events (user_id, kind, email) values (user_id_in, kind_in, v_email);
  -- Asks the app to send what is waiting. Sent after this change commits.
  -- The daily job sends anything this misses.
  begin
    perform net.http_post(url := 'https://jobs.mcloudconstruction.com/api/security/alerts', body := '{}'::jsonb);
  exception when others then
    raise warning 'Security alert ping skipped: %', sqlerrm;
  end;
exception when others then
  raise warning 'Security alert skipped: %', sqlerrm;
end;
$$;
revoke all on function record_staff_security_event(uuid, text, text) from public, anon, authenticated;

create or replace function watch_staff_login()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    perform record_staff_security_event(new.id, 'password_changed', new.email);
  end if;
  -- Told to the address being replaced.
  if new.email is distinct from old.email then
    perform record_staff_security_event(new.id, 'email_changed', old.email);
  end if;
  return new;
end;
$$;
revoke all on function watch_staff_login() from public, anon, authenticated;
drop trigger if exists staff_login_security_watch on auth.users;
create trigger staff_login_security_watch
  after update of encrypted_password, email on auth.users
  for each row execute function watch_staff_login();

create or replace function watch_staff_two_step()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.status::text = 'verified' then perform record_staff_security_event(old.user_id, 'app_removed', null); end if;
    return old;
  end if;
  if new.status::text = 'verified' and old.status::text <> 'verified' then
    perform record_staff_security_event(new.user_id, 'app_added', null);
  end if;
  return new;
end;
$$;
revoke all on function watch_staff_two_step() from public, anon, authenticated;
drop trigger if exists staff_two_step_security_watch on auth.mfa_factors;
create trigger staff_two_step_security_watch
  after update of status or delete on auth.mfa_factors
  for each row execute function watch_staff_two_step();

commit;
