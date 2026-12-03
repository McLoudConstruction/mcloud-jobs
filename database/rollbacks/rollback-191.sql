-- Undo 191. This restores the original functions, INCLUDING the open access.
begin;

CREATE OR REPLACE FUNCTION public.award_rfp(target_rfp_id uuid, target_company_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if current_staff_role() not in ('owner', 'estimator') then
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

CREATE OR REPLACE FUNCTION public.close_rfp_not_awarded(target_rfp_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if current_staff_role() not in ('owner', 'estimator') then
    raise exception 'Not authorized';
  end if;

  update rfps set status = 'not_awarded' where id = target_rfp_id;
  update rfp_recipients set status = 'not_awarded' where rfp_id = target_rfp_id;
end;
$function$;

grant execute on function public.award_rfp(uuid, uuid) to public, anon, authenticated, service_role;
grant execute on function public.close_rfp_not_awarded(uuid) to public, anon, authenticated, service_role;
grant execute on function public.assign_next_job_number_internal() to public, anon, authenticated, service_role;
grant execute on function public._capture_signature(text, uuid, uuid, text, jsonb, jsonb, jsonb, text) to public, anon, authenticated, service_role;

commit;
