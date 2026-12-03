-- McLoud Jobs database check. READ ONLY: this is a single SELECT and changes nothing.
-- Paste into the Supabase SQL editor, Run, then Export > CSV (or screenshot) and send it to Claude.
-- It never prints a stored setting value, only column names and whether they are filled.
with
expected_tables(t) as (values
  ('app_settings'),('jobs'),('job_estimate_items'),('estimate_scope_options'),('estimate_groups'),
  ('estimate_costs'),('assembly_templates'),('assembly_template_items'),('estimate_snippets'),
  ('estimate_approvals'),('estimate_engagement_events'),('material_prices'),('deferred_scope_items'),
  ('proposals'),('share_links'),('signature_events'),('payments'),('invoices'),('job_financials'),
  ('job_photos'),('staff_users'),('warranties'),('punch_lists'),('punch_items')
),
expected_columns(t, c) as (values
  ('deferred_scope_items','source_scope_option_id'),('deferred_scope_items','source_group_id'),
  ('material_prices','item_name'),('material_prices','unit_price'),
  ('jobs','stage'),('jobs','scope_items'),('jobs','estimate_mode'),
  ('app_settings','logo_url'),('app_settings','brand_color')
),
cols as (
  select table_name, column_name, data_type
  from information_schema.columns where table_schema = 'public'
),
settings_fields as (
  select e.key,
         count(*) filter (where e.value not in ('null'::jsonb, '""'::jsonb, '{}'::jsonb, '[]'::jsonb)) as filled,
         bool_or(e.key ~* '(secret|token|password|passwd|api_?key|private|credential|_key$|webhook)'
              or e.value::text ~* '(secret|refresh_token|access_token|password|api_?key|private_key)') as sensitive
  from public.app_settings a, lateral jsonb_each(to_jsonb(a)) e
  group by e.key
),
report(sort, section, item, result, detail) as (
  select 1, '1 App settings: protection', 'row level security',
         case when c.relrowsecurity then 'on' else 'OFF' end, ''
  from pg_class c where c.oid = 'public.app_settings'::regclass
  union all
  select 1, '1 App settings: protection', 'grant to ' || r.role,
         concat_ws(', ',
           case when has_table_privilege(r.role, 'public.app_settings', 'SELECT') then 'read' end,
           case when has_table_privilege(r.role, 'public.app_settings', 'INSERT') then 'insert' end,
           case when has_table_privilege(r.role, 'public.app_settings', 'UPDATE') then 'update' end,
           case when has_table_privilege(r.role, 'public.app_settings', 'DELETE') then 'delete' end), ''
  from (select rolname::text as role from pg_roles where rolname in ('anon','authenticated')) r
  union all
  select 1, '1 App settings: protection', 'policy ' || policyname,
         permissive || ' ' || cmd || ' to ' || array_to_string(roles, ','),
         'using: ' || coalesce(qual, '-') || ' | check: ' || coalesce(with_check, '-')
  from pg_policies where schemaname = 'public' and tablename = 'app_settings'
  union all
  select 2, '2 App settings: fields', key,
         case when sensitive and filled > 0 then 'LOOKS SECRET and is filled'
              when sensitive then 'looks secret, empty'
              when filled > 0 then 'filled' else 'empty' end, ''
  from settings_fields
  union all
  select 3, '3 Other ways to read app settings', 'view ' || v.viewname, 'check', ''
  from pg_views v where v.schemaname = 'public' and v.definition ilike '%app_settings%'
  union all
  select 3, '3 Other ways to read app settings', 'function ' || p.proname,
         case when p.prosecdef then 'security definer' else 'invoker' end,
         case when has_function_privilege('anon', p.oid, 'EXECUTE') then 'anon can run' else 'anon cannot run' end
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosrc ilike '%app_settings%'
  union all
  select 4, '4 Tables without row level security', c.relname::text, 'RLS OFF', ''
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity
  union all
  select 5, '5 Policies open to logged out visitors', tablename || ' / ' || policyname,
         cmd || ' to ' || array_to_string(roles, ','),
         'using: ' || coalesce(qual, '-') || ' | check: ' || coalesce(with_check, '-')
  from pg_policies
  where schemaname = 'public' and roles && array['public','anon']::name[]
    and permissive = 'PERMISSIVE'
    and (coalesce(qual, with_check) = 'true' or 'anon' = any(roles))
  union all
  select 6, '6 Expected tables', e.t,
         case when to_regclass('public.' || e.t) is null then 'MISSING' else 'ok' end, ''
  from expected_tables e
  union all
  select 7, '7 Expected columns', e.t || '.' || e.c,
         case when c.column_name is null then 'MISSING' else 'ok' end, coalesce(c.data_type, '')
  from expected_columns e left join cols c on c.table_name = e.t and c.column_name = e.c
  union all
  select 8, '8 View tracking columns found (067/068 reference)', table_name || '.' || column_name, 'present', data_type
  from cols where column_name ~* 'view'
  union all
  select 9, '9 Full column list', table_name::text, 'columns',
         string_agg(column_name || ':' || data_type, ', ' order by column_name)
  from cols group by table_name
  union all
  select 10, '10 Indexes on material_prices', indexname::text, 'index', indexdef
  from pg_indexes where schemaname = 'public' and tablename = 'material_prices'
)
select section, item, result, detail from report order by sort, item;
