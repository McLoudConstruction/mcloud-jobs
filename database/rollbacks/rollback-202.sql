-- Rolls back migration 202. Re-run migration 201's approve_change_order if you need the typed-name-only version.
drop function if exists approve_change_order(uuid, jsonb, boolean, numeric);
alter table change_orders drop column if exists approval_email_sent_at;
