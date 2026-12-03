-- Undoes migration 185. Deletes starter kits and kits in the new categories.
delete from assembly_templates where is_starter or category not in ('kitchen', 'bath') or tier is null;
alter table assembly_templates drop constraint if exists assembly_templates_tier_values;
alter table assembly_templates alter column tier set not null;
alter table assembly_templates add constraint assembly_templates_category_check check (category in ('kitchen', 'bath'));
alter table assembly_templates add constraint assembly_templates_tier_check check (tier in ('low', 'medium', 'high'));
alter table assembly_templates drop column if exists terms, drop column if exists timeline,
  drop column if exists payment_terms, drop column if exists recommendation_snippet,
  drop column if exists general_conditions, drop column if exists choice_pack,
  drop column if exists option_pack, drop column if exists is_starter;
alter table assembly_template_items drop column if exists detail, drop column if exists note,
  drop column if exists change_type, drop column if exists duration_days, drop column if exists swatch_label;
