alter table material_selections drop column if exists last_reminder_on, drop column if exists reminders_sent;
drop function if exists mark_messages_seen(uuid);
alter table job_questions drop column if exists customer_read_at;
alter table app_settings alter column review_reminder_days set default 5;
-- Context check is left wider; narrowing it could fail on rows written since.
