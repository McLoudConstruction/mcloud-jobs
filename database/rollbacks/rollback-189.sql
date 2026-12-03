-- Undo 189. This reopens whatever logged out access existed before.
begin;
do $$
begin
  drop policy if exists app_settings_189_block_anon on public.app_settings;
  -- This policy only exists if 189 itself switched row level security on.
  if exists (select 1 from pg_policies where schemaname = 'public'
             and tablename = 'app_settings' and policyname = 'app_settings_189_keep_signed_in') then
    alter table public.app_settings disable row level security;
    drop policy app_settings_189_keep_signed_in on public.app_settings;
  end if;
end $$;
commit;
