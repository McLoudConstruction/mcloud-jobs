-- 192: only staff can read the full settings row. Run AFTER the app update is live.
-- Customers, subcontractors and client documents read the safe list below
-- through app_settings_for_viewer(). Also closes proposal view tracking to
-- people with no access to the job. Safe to run more than once.
begin;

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
        'company_legal_name', 'company_address', 'company_phone', 'company_email', 'company_website',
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

drop policy if exists app_settings_192_staff_only_read on app_settings;
create policy app_settings_192_staff_only_read on app_settings
  as restrictive for select to authenticated
  using (coalesce(is_admin(), false));

create or replace function mark_proposal_doc_viewed(target_proposal_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update proposals
  set viewed_at = now()
  where id = target_proposal_id and viewed_at is null
    and (coalesce(is_admin(), false) or coalesce(has_job_portal_access(job_id), false));
end;
$$;

revoke all on function mark_proposal_doc_viewed(uuid) from public, anon;
grant execute on function mark_proposal_doc_viewed(uuid) to authenticated, service_role;

commit;
