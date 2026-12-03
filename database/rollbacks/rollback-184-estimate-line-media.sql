-- Undoes migration 184. Photo tags are deleted. The ids added to scope lines
-- are harmless to older code and are left in place.
drop policy if exists "Customers can view swatches on their estimate" on storage.objects;
drop function if exists can_view_line_media_file(text);
drop table if exists estimate_line_media;
drop function if exists trg_share_tagged_photo();
drop trigger if exists zz_base_scope_line_ids on jobs;
drop trigger if exists zz_scope_line_ids on jobs;
drop trigger if exists zz_scope_line_ids on estimate_scope_options;
drop trigger if exists zz_scope_line_ids on estimate_groups;
drop trigger if exists zz_scope_line_ids on proposals;
drop function if exists trg_scope_line_ids();
drop function if exists trg_base_scope_line_ids();
drop function if exists ensure_scope_line_ids(jsonb, jsonb);
