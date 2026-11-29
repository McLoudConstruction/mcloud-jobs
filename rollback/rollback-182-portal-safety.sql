-- Undoes migration 182. Run in the Supabase SQL Editor only if needed.
-- Cost values are copied back before the staff only table is removed, so
-- nothing is lost. Deploy the earlier app code at the same time.
-- Note: this puts cost and margin back where signed in customers can read them.

drop trigger if exists zz_block_signature_before_selections on jobs;
drop function if exists block_signature_before_selections();

drop policy if exists "Customers can view material photos on their estimate" on storage.objects;
drop function if exists can_view_estimate_material_file(text);

create or replace function get_job_material_photos(target_job_id uuid)
returns table(description text, image_url text, image_storage_path text)
language sql stable security definer set search_path = public
as $$
  select i.description, i.image_url, i.image_storage_path
  from job_estimate_items i
  where i.job_id = target_job_id
    and i.category = 'material'
    and (i.image_url is not null or i.image_storage_path is not null)
    and (has_job_portal_access(target_job_id) or is_admin());
$$;
drop function if exists material_is_on_estimate(uuid, uuid, uuid);

do $$
declare spec record;
begin
  for spec in
    select * from (values
      ('jobs', 'estimate_margin_percent'), ('jobs', 'estimate_sales_tax_percent'),
      ('jobs', 'projected_cost'), ('jobs', 'estimate_base_projected_cost'),
      ('estimate_scope_options', 'estimate_margin_percent'), ('estimate_scope_options', 'estimate_sales_tax_percent'),
      ('estimate_scope_options', 'projected_cost'),
      ('estimate_groups', 'estimate_margin_percent'), ('estimate_groups', 'estimate_sales_tax_percent'),
      ('estimate_groups', 'projected_cost')
    ) as t(tbl, col)
  loop
    execute format('drop trigger if exists zz_stash_%s on %I', spec.col, spec.tbl);
  end loop;
  execute 'drop trigger if exists zz_drop_estimate_cost on jobs';
  execute 'drop trigger if exists zz_drop_estimate_cost on estimate_scope_options';
  execute 'drop trigger if exists zz_drop_estimate_cost on estimate_groups';
end $$;

update jobs j set
  estimate_margin_percent = c.estimate_margin_percent,
  estimate_sales_tax_percent = c.estimate_sales_tax_percent,
  projected_cost = c.projected_cost,
  estimate_base_projected_cost = c.estimate_base_projected_cost
from estimate_costs c where c.record_type = 'job' and c.record_id = j.id;

update estimate_scope_options o set
  estimate_margin_percent = c.estimate_margin_percent,
  estimate_sales_tax_percent = c.estimate_sales_tax_percent,
  projected_cost = c.projected_cost
from estimate_costs c where c.record_type = 'scope_option' and c.record_id = o.id;

update estimate_groups g set
  estimate_margin_percent = c.estimate_margin_percent,
  estimate_sales_tax_percent = c.estimate_sales_tax_percent,
  projected_cost = c.projected_cost
from estimate_costs c where c.record_type = 'estimate_group' and c.record_id = g.id;

drop function if exists stash_estimate_cost();
drop function if exists drop_estimate_cost();

-- Restore the over budget check and submit function by re-running the
-- "create or replace function" blocks in:
--   supabase-migration-047-budget-notifications.sql  (check_job_over_budget)
--   supabase-migration-178-alternates-as-estimates.sql  (submit_estimate_groups)
-- Re-running those two whole files is safe.

drop table if exists estimate_costs;
