-- Undo 195. Per line margins and quantity notes are deleted. Saved prices stay.
begin;
alter table job_estimate_items drop column if exists margin_percent;
alter table job_estimate_items drop column if exists book_margin_percent;
alter table job_estimate_items drop column if exists qty_source;
alter table job_estimate_items drop column if exists price_book_item_id;
alter table app_settings drop column if exists feature_estimate_builder;
commit;
