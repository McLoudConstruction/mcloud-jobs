-- Run in Supabase SQL Editor after migration 186. Safe to re-run.
-- Rollback: database/rollbacks/rollback-187-estimate-approval.sql
--
-- ESTIMATE APPROVAL (separate from the contract)
--
-- A customer approves their estimate with a signature. That records exactly
-- what was approved, creates the invoices from the estimate's payment terms,
-- and unlocks the contract. It never signs or finalizes the contract.
--
-- Estimates sent for the first time after this migration require approval
-- before the customer can sign the contract. Estimates already sent keep the
-- flow they had.

alter table jobs add column if not exists estimate_approval_required boolean not null default false;
alter table jobs add column if not exists estimate_approved_at timestamptz;

create or replace function trg_require_estimate_approval()
returns trigger
language plpgsql
as $$
begin
  if new.proposal_sent_at is not null and (tg_op = 'INSERT' or old.proposal_sent_at is null)
     and new.contract_finalized_at is null
     and (new.contract_signatures -> 'owner' ->> 'signature') is null then
    new.estimate_approval_required := true;
  end if;
  return new;
end;
$$;
drop trigger if exists yy_require_estimate_approval on jobs;
create trigger yy_require_estimate_approval
  before insert or update of proposal_sent_at on jobs
  for each row execute function trg_require_estimate_approval();

create table if not exists estimate_approvals (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  proposal_id uuid,
  status text not null default 'active' check (status in ('active', 'void')),
  approved_at timestamptz not null default now(),
  approver_user_id uuid,
  approver_email text,
  signature jsonb not null,
  notice_version text not null,
  notice_text text not null,
  notice_acknowledged_at timestamptz not null,
  total numeric not null,
  deposit_amount numeric not null default 0,
  payment_terms jsonb not null default '{}'::jsonb,
  schedule jsonb not null default '[]'::jsonb,
  -- What the database held at the moment of approval.
  record jsonb not null,
  -- What the customer had on screen.
  document jsonb not null,
  deposit_invoice_id uuid references invoices(id) on delete set null,
  invoice_ids uuid[] not null default '{}',
  voided_at timestamptz,
  voided_by text,
  void_reason text
);
create unique index if not exists estimate_approvals_one_active on estimate_approvals (job_id) where status = 'active';
create index if not exists estimate_approvals_job_idx on estimate_approvals (job_id);
alter table estimate_approvals enable row level security;
drop policy if exists "Admin can read estimate approvals" on estimate_approvals;
create policy "Admin can read estimate approvals" on estimate_approvals for select using (is_admin());
drop policy if exists "Customers can read their estimate approvals" on estimate_approvals;
create policy "Customers can read their estimate approvals" on estimate_approvals for select using (has_job_portal_access(job_id));
-- No insert, update or delete policies: only the functions below write here.

alter table signature_events drop constraint if exists signature_events_document_type_check;
alter table signature_events add constraint signature_events_document_type_check
  check (document_type in ('contract', 'change_order', 'work_order', 'lien_waiver', 'pay_app', 'estimate_approval'));

-- The payment draws for a set of terms. Mirrors lib/paymentTerms.js.
create or replace function estimate_payment_schedule(terms jsonb, total numeric)
returns jsonb
language plpgsql
immutable
as $$
declare
  t numeric := round(coalesce(total, 0), 2);
  kind text := coalesce(terms ->> 'kind', 'deposit_percent');
  rows jsonb := '[]'::jsonb;
  line jsonb;
  n int;
  i int := 0;
  sum_percent numeric := 0;
  used numeric := 0;
  amount numeric;
  deposit numeric := 0;
  percent numeric;
  balance text;
begin
  if kind = 'progress' and jsonb_typeof(terms -> 'schedule') = 'array' and jsonb_array_length(terms -> 'schedule') > 0 then
    n := jsonb_array_length(terms -> 'schedule');
    select coalesce(sum((s ->> 'percent')::numeric), 0) into sum_percent from jsonb_array_elements(terms -> 'schedule') s;
    for line in select * from jsonb_array_elements(terms -> 'schedule') loop
      i := i + 1;
      percent := coalesce((line ->> 'percent')::numeric, 0);
      amount := round(t * percent / 100, 2);
      if i = n and abs(sum_percent - 100) < 0.001 then amount := t - used; end if;
      used := used + amount;
      rows := rows || jsonb_build_array(jsonb_build_object(
        'label', line ->> 'label', 'percent', percent, 'amount', amount,
        'deposit', i = 1 and (coalesce((line ->> 'deposit')::boolean, false) or (line ->> 'label') ~* 'deposit')));
    end loop;
    return rows;
  end if;

  if kind <> 'progress' and nullif(terms ->> 'deposit_amount', '') is not null then
    deposit := round(least((terms ->> 'deposit_amount')::numeric, t), 2);
  elsif kind <> 'progress' then
    deposit := round(t * least(greatest(coalesce(nullif(terms ->> 'deposit_percent', '')::numeric, 0), 0), 100) / 100, 2);
  end if;
  balance := case kind
    when 'net_days' then 'Balance due within ' || coalesce(nullif(terms ->> 'net_days', ''), '30') || ' days of invoice'
    when 'custom' then 'Balance per the terms above'
    else 'Balance due at completion' end;
  if deposit > 0 then
    rows := rows || jsonb_build_array(jsonb_build_object('label', 'Deposit due at approval',
      'percent', case when t > 0 then round(deposit / t * 100, 1) else 0 end, 'amount', deposit, 'deposit', true));
  end if;
  if t - deposit > 0 or deposit = 0 then
    if deposit = 0 then balance := regexp_replace(balance, '^Balance', 'Payment'); end if;
    rows := rows || jsonb_build_array(jsonb_build_object('label', balance,
      'percent', case when deposit > 0 and t > 0 then round(100 - deposit / t * 100, 1) else 100 end,
      'amount', t - deposit, 'deposit', false));
  end if;
  return rows;
end;
$$;

create or replace function approve_estimate(
  target_job_id uuid,
  signature_payload jsonb,
  notice_version_in text,
  notice_acknowledged boolean,
  expected_total numeric,
  document_in jsonb,
  target_proposal_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  j jobs%rowtype;
  p proposals%rowtype;
  settings jsonb;
  has_picks boolean;
  until_day date;
  zone text;
  final_total numeric;
  terms jsonb;
  draws jsonb;
  draw jsonb;
  deposit numeric := 0;
  new_id uuid := gen_random_uuid();
  captured jsonb;
  snapshot jsonb;
  inv uuid;
  inv_ids uuid[] := '{}';
  deposit_inv uuid;
  n int := 0;
begin
  if auth.uid() is null or not has_job_portal_access(target_job_id) then
    raise exception 'Not authorized';
  end if;
  select * into j from jobs where id = target_job_id for update;

  if j.contract_finalized_at is not null or (j.contract_signatures -> 'owner' ->> 'signature') is not null then
    raise exception 'The contract for this project is already signed';
  end if;
  if exists (select 1 from estimate_approvals where job_id = target_job_id and status = 'active') then
    raise exception 'This estimate is already approved';
  end if;
  if notice_acknowledged is not true or notice_version_in is distinct from 'mo-429.012-v1' then
    raise exception 'Please read and acknowledge the Notice to Owner';
  end if;
  if signature_payload ->> 'consent' is distinct from 'true' then
    raise exception 'Please agree to sign electronically';
  end if;
  if document_in is null or jsonb_typeof(document_in) <> 'object' or length(document_in::text) > 600000 then
    raise exception 'The estimate could not be recorded. Please reload and try again';
  end if;

  select to_jsonb(s) into settings from app_settings s where id = 1;

  if target_proposal_id is not null then
    select * into p from proposals where id = target_proposal_id and job_id = target_job_id and sent_at is not null;
    if not found then
      raise exception 'That version of the estimate is not available to approve';
    end if;
  elsif j.proposal_sent_at is null then
    raise exception 'This estimate has not been sent to you yet';
  end if;

  zone := coalesce(nullif(settings ->> 'timezone', ''), 'America/Chicago');
  until_day := coalesce(
    j.estimate_valid_until,
    (coalesce(p.sent_at, j.proposal_sent_at) at time zone zone)::date
      + coalesce(nullif(j.estimate_valid_days, 0), nullif(settings ->> 'default_estimate_valid_days', '')::int, 30));
  if until_day < (now() at time zone zone)::date then
    raise exception 'This estimate has expired. Please contact us to confirm pricing';
  end if;

  if target_proposal_id is not null then
    if j.estimate_groups_submitted_at is not null and j.selected_proposal_id is distinct from p.id then
      raise exception 'A different version of this estimate was already chosen. Please contact us';
    end if;
    update jobs set selected_proposal_id = p.id, scope_items = p.scope_items, additional_terms = p.additional_terms,
      estimate_groups_submitted_at = coalesce(estimate_groups_submitted_at, now())
    where id = target_job_id;
    update job_financials set contract_price = p.contract_price where job_id = target_job_id;
  else
    has_picks := exists (select 1 from estimate_groups where job_id = target_job_id)
      or (j.estimate_mode = 'multi' and exists (select 1 from estimate_scope_options where job_id = target_job_id));
    if has_picks and j.estimate_groups_submitted_at is null then
      perform submit_estimate_groups(target_job_id);
    end if;
  end if;

  select * into j from jobs where id = target_job_id;
  select round(contract_price, 2) into final_total from job_financials where job_id = target_job_id;
  if final_total is null or final_total <= 0 then
    raise exception 'This estimate does not have a price yet';
  end if;
  if expected_total is null or abs(final_total - expected_total) > 0.01 then
    raise exception 'The price changed while you were reviewing. Please reload and check the total';
  end if;

  terms := case
    when coalesce(j.payment_terms ->> 'kind', '') <> '' then j.payment_terms
    when coalesce(settings -> ('default_payment_terms_' || coalesce(j.project_type, 'residential')) ->> 'kind', '') <> ''
      then settings -> ('default_payment_terms_' || coalesce(j.project_type, 'residential'))
    when j.project_type = 'commercial' then '{"kind":"net_days","net_days":30}'::jsonb
    else '{"kind":"deposit_percent","deposit_percent":50}'::jsonb
  end;
  draws := estimate_payment_schedule(terms, final_total);
  select coalesce(sum((d ->> 'amount')::numeric), 0) into deposit
  from jsonb_array_elements(draws) d where (d ->> 'deposit')::boolean;

  snapshot := jsonb_build_object(
    'total', final_total, 'payment_terms', terms, 'schedule', draws,
    'scope_items', j.scope_items, 'additional_terms', j.additional_terms,
    'selected_scope_option_id', j.selected_scope_option_id, 'proposal_id', target_proposal_id,
    'included_options', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label, 'price', price) order by sort_order), '[]'::jsonb)
                         from estimate_groups where job_id = target_job_id and included),
    'project_number', j.project_number, 'project_address', j.project_address, 'customer_name', j.customer_name,
    'notice_version', notice_version_in, 'viewed_document', document_in);

  captured := _capture_signature('estimate_approval', new_id, target_job_id, 'owner', null, signature_payload, snapshot);

  -- One invoice per draw. The deposit is ready to pay now; the rest wait.
  -- Skipped when the office already created invoices for this job.
  if not exists (select 1 from invoices where job_id = target_job_id) then
    for draw in select * from jsonb_array_elements(draws) loop
      if (draw ->> 'amount')::numeric <= 0 then continue; end if;
      n := n + 1;
      insert into invoices (job_id, description, amount, status, sent_at, invoiced_at)
      values (target_job_id,
        'Invoice ' || n || ': ' || case when (draw ->> 'deposit')::boolean then 'Deposit' else draw ->> 'label' end,
        (draw ->> 'amount')::numeric,
        case when (draw ->> 'deposit')::boolean then 'sent' else 'not_sent' end,
        case when (draw ->> 'deposit')::boolean then now() end,
        case when (draw ->> 'deposit')::boolean then now() end)
      returning id into inv;
      inv_ids := inv_ids || inv;
      if (draw ->> 'deposit')::boolean then deposit_inv := inv; end if;
    end loop;
  end if;

  insert into estimate_approvals (id, job_id, proposal_id, approver_user_id, approver_email, signature,
    notice_version, notice_text, notice_acknowledged_at, total, deposit_amount, payment_terms, schedule, record, document,
    deposit_invoice_id, invoice_ids)
  values (new_id, target_job_id, target_proposal_id, auth.uid(), auth.jwt() ->> 'email', captured,
    notice_version_in, 'FAILURE OF THIS CONTRACTOR TO PAY THOSE PERSONS SUPPLYING MATERIAL OR SERVICES TO COMPLETE THIS CONTRACT CAN RESULT IN THE FILING OF A MECHANIC''S LIEN ON THE PROPERTY WHICH IS THE SUBJECT OF THIS CONTRACT PURSUANT TO CHAPTER 429, RSMO. TO AVOID THIS RESULT YOU MAY ASK THIS CONTRACTOR FOR "LIEN WAIVERS" FROM ALL PERSONS SUPPLYING MATERIAL OR SERVICES FOR THE WORK DESCRIBED IN THIS CONTRACT. FAILURE TO SECURE LIEN WAIVERS MAY RESULT IN YOUR PAYING FOR LABOR AND MATERIAL TWICE.', now(), final_total, deposit, terms, draws, snapshot - 'viewed_document', document_in, deposit_inv, inv_ids);

  update jobs set estimate_approved_at = now(),
    milestones = case when jsonb_typeof(milestones) = 'array' and jsonb_array_length(milestones) > 0 then milestones
      else (select coalesce(jsonb_agg(jsonb_build_object('desc', d ->> 'label',
              'amount', '$' || regexp_replace(to_char((d ->> 'amount')::numeric, 'FM999,999,999,990.00'), '\.00$', ''))), '[]'::jsonb)
            from jsonb_array_elements(draws) d) end
  where id = target_job_id;

  insert into notifications (job_id, message)
  values (target_job_id, 'Project #' || coalesce(j.project_number, '') || ' (' || coalesce(j.customer_name, 'customer')
    || ') approved their estimate for $' || to_char(final_total, 'FM999,999,999,990.00') || '. The contract is the next step.');

  return new_id;
end;
$$;
revoke all on function approve_estimate(uuid, jsonb, text, boolean, numeric, jsonb, uuid) from public, anon;
grant execute on function approve_estimate(uuid, jsonb, text, boolean, numeric, jsonb, uuid) to authenticated;

-- Staff correction. The approval is kept and marked void, the signature trail
-- records it, and unpaid invoices it created are removed.
create or replace function void_estimate_approval(target_approval_id uuid, reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  a estimate_approvals%rowtype;
begin
  if not coalesce(is_admin(), false) then
    raise exception 'Only staff can void an approval';
  end if;
  if btrim(coalesce(reason, '')) = '' then
    raise exception 'Give a reason for voiding the approval';
  end if;
  select * into a from estimate_approvals where id = target_approval_id for update;
  if not found or a.status <> 'active' then
    raise exception 'That approval is not active';
  end if;
  if exists (select 1 from invoices i where i.id = any(a.invoice_ids)
             and (i.status = 'paid' or exists (select 1 from payments p where p.invoice_id = i.id and p.status in ('processing', 'succeeded')))) then
    raise exception 'A payment has been made against this approval. Refund or adjust it first';
  end if;

  perform _capture_signature('estimate_approval', a.id, a.job_id, 'owner', a.signature, null,
    jsonb_build_object('total', a.total, 'reason', reason), btrim(reason));
  update estimate_approvals set status = 'void', voided_at = now(), voided_by = auth.jwt() ->> 'email', void_reason = btrim(reason)
  where id = a.id;
  delete from invoices where id = any(a.invoice_ids) and status <> 'paid';
  update jobs set estimate_approved_at = null where id = a.job_id;
end;
$$;
revoke all on function void_estimate_approval(uuid, text) from public, anon;
grant execute on function void_estimate_approval(uuid, text) to authenticated;

-- An approved estimate cannot be quietly reopened.
create or replace function trg_keep_approved_estimate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.estimate_groups_submitted_at is not null and new.estimate_groups_submitted_at is null
     and exists (select 1 from estimate_approvals where job_id = new.id and status = 'active') then
    raise exception 'The customer approved this estimate. Void the approval before unlocking it';
  end if;
  return new;
end;
$$;
drop trigger if exists zz_keep_approved_estimate on jobs;
create trigger zz_keep_approved_estimate
  before update of estimate_groups_submitted_at on jobs
  for each row execute function trg_keep_approved_estimate();

-- The contract gate from migration 182, plus approval for newer estimates.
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
  if new.estimate_approval_required and new.estimate_approved_at is null then
    raise exception 'Please approve your estimate before signing the contract.';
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
