-- Rollback for migration 187. Deploy the previous app code first.
--
-- Approvals are customer signatures, so the table is renamed out of the way
-- rather than deleted. signature_events rows cannot be removed, so its wider
-- document type check stays.

drop trigger if exists yy_require_estimate_approval on jobs;
drop function if exists trg_require_estimate_approval();
drop trigger if exists zz_keep_approved_estimate on jobs;
drop function if exists trg_keep_approved_estimate();
drop function if exists approve_estimate(uuid, jsonb, text, boolean, numeric, jsonb, uuid);
drop function if exists void_estimate_approval(uuid, text);
drop function if exists estimate_payment_schedule(jsonb, numeric);

-- Contract gate as it was after migration 182.
create or replace function block_signature_before_selections()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if is_admin() or auth.uid() is null then
    return new;
  end if;
  if (new.contract_signatures -> 'owner' ->> 'signature') is null
     or (new.contract_signatures -> 'owner') is not distinct from (old.contract_signatures -> 'owner') then
    return new;
  end if;
  if new.estimate_groups_submitted_at is null and (
       (new.estimate_mode = 'multi' and exists (select 1 from estimate_scope_options where job_id = new.id))
       or exists (select 1 from estimate_groups where job_id = new.id)
     ) then
    raise exception 'Please submit your selections on your estimate before signing the contract.';
  end if;
  return new;
end;
$$;

alter table if exists estimate_approvals rename to estimate_approvals_rolled_back;
alter table jobs drop column if exists estimate_approval_required;
alter table jobs drop column if exists estimate_approved_at;
