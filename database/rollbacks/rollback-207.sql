-- Undoes 207. Removes saved checklists, kit cost lines and price book wording.
begin;
drop trigger if exists no_unpriced_send on jobs;
drop trigger if exists zz_choice_gc on jobs;
drop trigger if exists estimate_item_priced on job_estimate_items;
drop function if exists trg_no_unpriced_send();
drop function if exists trg_choice_gc();
drop function if exists trg_estimate_item_priced();
drop function if exists save_estimate_gc(uuid, uuid, numeric, jsonb, numeric, numeric, text, jsonb);
drop function if exists clear_estimate_gc(uuid);
drop function if exists _mirror_gc(uuid, uuid);
drop table if exists estimate_gc;
drop table if exists gc_rules;
drop table if exists kit_cost_lines;
-- The starter bath kit goes too. Price book items it added are kept; any still
-- showing no cost can be removed on the Price book page.
delete from assembly_templates where is_starter and label = 'Bath: curbless tile or acrylic shower';
alter table estimate_scope_options drop column if exists gc_price, drop column if exists gc_description, drop column if exists gc_scope_items;
alter table job_estimate_items drop column if exists needs_price, drop column if exists gc_rule_key;
alter table price_book_items drop column if exists scope_text, drop column if exists scope_detail,
  drop column if exists change_type, drop column if exists swatch_label, drop column if exists compare_key;
commit;
