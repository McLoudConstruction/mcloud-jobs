-- 189: stop logged out visitors from reading or changing app_settings.
-- Safe to run more than once. Does not delete or change any data.
-- Undo: rollback/supabase-migration-189-rollback.sql
--
-- Signed in users and server code using the service role key keep working as before.
-- Any page that reads settings while logged out will get nothing back, so after running,
-- test (in a private window) the login pages, an estimate link, the review page and the
-- subcontractor application. If something looks wrong, run the rollback.
begin;
do $$
begin
  if to_regclass('public.app_settings') is null then
    raise exception 'app_settings table not found; nothing changed';
  end if;

  -- If row level security was off, keep signed in access exactly as open as it was.
  if not (select relrowsecurity from pg_class where oid = 'public.app_settings'::regclass) then
    drop policy if exists app_settings_189_keep_signed_in on public.app_settings;
    create policy app_settings_189_keep_signed_in on public.app_settings
      as permissive for all to authenticated using (true) with check (true);
    alter table public.app_settings enable row level security;
  end if;

  -- A restrictive policy overrides every permissive one for logged out visitors,
  -- whatever the existing policies are called.
  drop policy if exists app_settings_189_block_anon on public.app_settings;
  create policy app_settings_189_block_anon on public.app_settings
    as restrictive for all to anon using (false) with check (false);
end $$;
commit;

select policyname, permissive, cmd, roles from pg_policies
where schemaname = 'public' and tablename = 'app_settings' order by policyname;
