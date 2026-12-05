drop trigger if exists estimate_first_view_notify on estimate_engagement_events;
drop function if exists notify_staff_on_first_estimate_view();
drop table if exists estimate_first_views;
drop function if exists record_email_event(text, text, text, text[], boolean, timestamptz);
drop table if exists email_deliveries;
alter table communications_log drop column if exists provider_message_id;
