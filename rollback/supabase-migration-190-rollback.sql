-- Undo 190 indexes and the generated column. The two deferred_scope_items columns
-- are left in place because dropping them could lose data and they are harmless.
begin;
drop index if exists public.material_prices_item_name_uq;
drop index if exists public.material_prices_item_key_uq;
alter table if exists public.material_prices drop column if exists item_key;
commit;
