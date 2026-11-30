-- 195: the one screen estimate. Per line margin, where a quantity came from,
-- which price book item a cost came from, and the switch that shows the new
-- screen. Needs 194. Additive and safe to run more than once.
begin;

alter table job_estimate_items add column if not exists margin_percent numeric
  check (margin_percent >= 0 and margin_percent < 100);
alter table job_estimate_items add column if not exists book_margin_percent numeric
  check (book_margin_percent >= 0 and book_margin_percent < 100);
alter table job_estimate_items add column if not exists qty_source jsonb;
alter table job_estimate_items add column if not exists price_book_item_id uuid
  references price_book_items(id) on delete set null;

alter table app_settings add column if not exists feature_estimate_builder boolean not null default false;

commit;
