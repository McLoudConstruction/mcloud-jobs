-- Undoes 211. Saved languages and passed bids are lost.
begin;

drop view if exists sub_visible_rfps;
create view sub_visible_rfps as
select
  rr.id, rr.company_id, rr.rfp_id, rr.status, rr.sent_at, rr.first_viewed_at, rr.responded_at,
  rr.proposal_amount, rr.proposal_duration, rr.proposal_exclusions, rr.proposal_text, rr.proposal_files,
  r.title, r.description, r.job_id, r.photo_ids,
  j.job_number, j.estimate_number, j.customer_name, j.job_type, j.stage, j.project_address,
  r.expected_by, j.project_number
from rfp_recipients rr
join rfps r on r.id = rr.rfp_id
left join jobs j on j.id = r.job_id
where is_sub_portal_admin(rr.company_id);
revoke all on sub_visible_rfps from public, anon, authenticated;
grant select on sub_visible_rfps to authenticated, service_role;

drop trigger if exists trg_rfp_recipient_clear_pass on rfp_recipients;
drop function if exists trg_rfp_recipient_clear_pass();
drop function if exists pass_on_rfp(uuid, boolean);
alter table rfp_recipients drop column if exists passed_at;
drop function if exists set_sub_portal_language(text);
alter table sub_portal_users drop constraint if exists sub_portal_users_language_check;
alter table sub_portal_users drop column if exists language;
drop function if exists sub_portal_v2_enabled();
alter table app_settings drop column if exists feature_sub_portal_v2;

commit;
