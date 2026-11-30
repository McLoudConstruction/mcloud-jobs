-- Undo 192. The app keeps working either way.
begin;
drop policy if exists app_settings_192_staff_only_read on app_settings;
drop function if exists app_settings_for_viewer();
create or replace function mark_proposal_doc_viewed(target_proposal_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update proposals set viewed_at = now() where id = target_proposal_id and viewed_at is null;
end;
$$;
grant execute on function mark_proposal_doc_viewed(uuid) to public, anon, authenticated;
commit;
