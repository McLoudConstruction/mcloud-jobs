-- McLoud Jobs database check 2. READ ONLY: a single SELECT that changes nothing.
-- Lists database functions a logged out visitor can run with elevated rights, the access
-- helper functions, and the access rules on the tables the price book will build on.
with fn as (
  select p.oid, p.proname, p.prosecdef, p.prokind,
         p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as signature,
         pg_get_function_result(p.oid) as returns,
         has_function_privilege('anon', p.oid, 'EXECUTE') as anon_runs,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_runs,
         p.prorettype = 'trigger'::regtype as is_trigger
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
),
report(sort, section, item, result, detail) as (
  select 1, '1 Elevated functions open to logged out visitors', signature,
         'returns ' || returns, pg_get_functiondef(oid)
  from fn where prosecdef and anon_runs and not is_trigger
  union all
  select 2, '2 Access helper functions', signature,
         concat_ws(', ', case when prosecdef then 'security definer' else 'invoker' end,
                   case when anon_runs then 'anon can run' end,
                   case when auth_runs then 'signed in can run' end),
         pg_get_functiondef(oid)
  from fn where proname ~ '^(is_|has_|current_|my_)' and not (prosecdef and anon_runs)
  union all
  select 3, '3 Table access rules', tablename || ' / ' || policyname,
         permissive || ' ' || cmd || ' to ' || array_to_string(roles, ','),
         'using: ' || coalesce(qual, '-') || ' | check: ' || coalesce(with_check, '-')
  from pg_policies
  where schemaname = 'public'
    and tablename in ('jobs','material_prices','job_estimate_items','estimate_costs',
                      'warranties','staff_users','job_financials')
)
select section, item, result, detail from report order by sort, item;
