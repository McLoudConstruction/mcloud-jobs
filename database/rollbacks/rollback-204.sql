drop function if exists choose_selection_option(uuid, uuid);
alter table material_selection_options drop column if exists care_note, drop column if exists price_delta;
alter table material_selections drop column if exists ordered_at, drop column if exists why, drop column if exists decide_by;
