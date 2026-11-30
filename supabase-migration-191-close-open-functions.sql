-- 191: close database functions that did not properly check who was calling.
-- Safe to run more than once. Changes no data.
-- Undo: rollback/supabase-migration-191-rollback.sql
--
-- 1. award_rfp and close_rfp_not_awarded let through anyone without a staff role,
--    including logged out visitors, because an empty role skipped the check.
-- 2. _capture_signature (internal helper) could be called directly and write
--    signature audit records.
-- 3. assign_next_job_number_internal showed job numbers to logged out visitors.
begin;

create or replace function public.award_rfp(target_rfp_id uuid, target_company_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if not coalesce(current_staff_role() in ('owner', 'estimator'), false) then
    raise exception 'Not authorized';
  end if;
  if not exists (select 1 from rfp_recipients where rfp_id = target_rfp_id and company_id = target_company_id) then
    raise exception 'That company was not sent this RFP';
  end if;

  update rfps set status = 'awarded', awarded_company_id = target_company_id, awarded_at = now()
  where id = target_rfp_id;

  update rfp_recipients set status = 'awarded'
  where rfp_id = target_rfp_id and company_id = target_company_id;

  update rfp_recipients set status = 'not_awarded'
  where rfp_id = target_rfp_id and company_id <> target_company_id;
end;
$function$;

create or replace function public.close_rfp_not_awarded(target_rfp_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if not coalesce(current_staff_role() in ('owner', 'estimator'), false) then
    raise exception 'Not authorized';
  end if;

  update rfps set status = 'not_awarded' where id = target_rfp_id;
  update rfp_recipients set status = 'not_awarded' where rfp_id = target_rfp_id;
end;
$function$;

do $$
declare
  f text;
  invoker_callers boolean;
begin
  foreach f in array array[
    'public.award_rfp(uuid, uuid)',
    'public.close_rfp_not_awarded(uuid)',
    'public.assign_next_job_number_internal()',
    'public._capture_signature(text, uuid, uuid, text, jsonb, jsonb, jsonb, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;

  -- Signed in users lose direct access to the signature helper too, but only if every
  -- function that calls it runs with its owner's rights (so signing keeps working).
  select exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname <> '_capture_signature'
      and strpos(p.prosrc, '_capture_signature') > 0 and not p.prosecdef
  ) into invoker_callers;
  if not invoker_callers then
    revoke execute on function public._capture_signature(text, uuid, uuid, text, jsonb, jsonb, jsonb, text) from authenticated;
  end if;
end $$;

commit;

-- Result: please export this as CSV and send it to Claude.
select '1 access now' as section, p.proname as item,
       concat('logged out: ', has_function_privilege('anon', p.oid, 'EXECUTE'),
              ' / signed in: ', has_function_privilege('authenticated', p.oid, 'EXECUTE')) as detail
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('award_rfp', 'close_rfp_not_awarded', 'assign_next_job_number_internal', '_capture_signature')
union all
select '2 callers of signature helper', p.proname,
       case when p.prosecdef then 'owner rights' else 'caller rights' end
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname <> '_capture_signature' and strpos(p.prosrc, '_capture_signature') > 0
union all
select '3 other checks to review', p.proname, pg_get_functiondef(p.oid)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and (p.proname in ('_outreach_caller_ok', '_review_caller_ok', '_is_trusted_context', '_bot_gate')
       or strpos(p.prosrc, 'current_staff_role() not in') > 0)
order by 1, 2;
