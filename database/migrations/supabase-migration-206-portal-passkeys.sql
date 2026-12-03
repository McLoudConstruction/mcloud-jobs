-- Portal v3 passkeys (WebAuthn). Safe to re-run.
-- Credentials and challenges are written only by the server routes
-- (service role). A signed-in customer can read and remove their own.

create table if not exists portal_webauthn_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  credential_id text not null unique,
  public_key text not null,               -- base64url
  sign_count integer not null default 0,
  transports text[],
  device_name text,
  backed_up boolean,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists portal_webauthn_credentials_user_idx on portal_webauthn_credentials(user_id);
alter table portal_webauthn_credentials enable row level security;
drop policy if exists "own passkeys read" on portal_webauthn_credentials;
create policy "own passkeys read" on portal_webauthn_credentials for select using (user_id = auth.uid());
drop policy if exists "own passkeys delete" on portal_webauthn_credentials;
create policy "own passkeys delete" on portal_webauthn_credentials for delete using (user_id = auth.uid());

-- One short-lived row per ceremony. No policies: only the service role touches it.
create table if not exists portal_webauthn_challenges (
  id uuid primary key default gen_random_uuid(),
  challenge text not null,
  user_id uuid,
  kind text not null check (kind in ('register', 'authenticate')),
  expires_at timestamptz not null default (now() + interval '5 minutes')
);
alter table portal_webauthn_challenges enable row level security;

-- The once-only offer banner.
create table if not exists portal_passkey_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  offer_seen_at timestamptz,
  offer_dismissed_at timestamptz
);
alter table portal_passkey_prefs enable row level security;
drop policy if exists "own passkey prefs read" on portal_passkey_prefs;
create policy "own passkey prefs read" on portal_passkey_prefs for select using (user_id = auth.uid());
drop policy if exists "own passkey prefs write" on portal_passkey_prefs;
create policy "own passkey prefs write" on portal_passkey_prefs for insert with check (user_id = auth.uid());
drop policy if exists "own passkey prefs update" on portal_passkey_prefs;
create policy "own passkey prefs update" on portal_passkey_prefs for update using (user_id = auth.uid()) with check (user_id = auth.uid());
