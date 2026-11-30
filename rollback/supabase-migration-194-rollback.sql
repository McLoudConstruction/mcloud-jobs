-- Undo 194. This deletes the price book and its history. The old material price
-- list is left as it is. Export the price book first if you have added to it.
begin;
drop trigger if exists material_prices_to_book on material_prices;
drop function if exists trg_material_prices_to_book();
drop table if exists price_book_item_history;
drop table if exists price_book_items;
drop function if exists trg_price_book_to_material_prices();
drop function if exists trg_price_book_history();
drop function if exists trg_price_book_touch();
alter table app_settings drop column if exists default_margin_percent;
alter table app_settings drop column if exists default_material_tax_percent;
commit;
