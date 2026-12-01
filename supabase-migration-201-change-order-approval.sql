-- ═══════════════════════════════════════════════════════════════════════
-- Change order approval without a signature drawing, plus mandatory COs.
--
-- 1. A customer approves by typing their name and ticking a box that
--    names the amount. The approval is written to an append-only audit
--    table (who, what amount, when, IP, device) and stamps approved_at on
--    the change order. No signature image is stored for this path.
-- 2. A change order can be marked mandatory: the customer has no decline
--    option (enforced here, not just hidden in the UI). It can also be
--    flagged "work stopped until approved", which drives the follow ups.
-- Customers only have SELECT on change_orders, so all writes go through
-- security definer functions, same as the earlier sign and decline paths.
-- ═══════════════════════════════════════════════════════════════════════

alter table change_orders add column if not exists is_mandatory boolean not null default false;
alter table change_orders add column if not exists work_stopped boolean not null default false;
alter table change_orders add column if not exists approved_at timestamptz;
alter table change_orders add column if not exists approved_by_name text;
alter table change_orders add column if not exists approval_reminders_sent integer not null default 0;
alter table change_orders add column if not exists approval_last_reminder_at timestamptz;

create table if not exists change_order_approvals (
  id uuid primary key default gen_random_uuid(),
  change_order_id uuid not null references change_orders(id) on delete cascade,
  job_id uuid not null,
  signer_user_id uuid,
  signer_email text,
  typed_name text not null,
  checkbox_accepted boolean not null,
  amount_approved numeric not null,
  description_snapshot text,
  is_mandatory boolean not null default false,
  ip_address text,
  user_agent text,
  approved_at timestamptz not null default now()
);
create unique index if not exists change_order_approvals_one_per_co on change_order_approvals (change_order_id);

alter table change_order_approvals enable row level security;
drop policy if exists "change_order_approvals_read" on change_order_approvals;
create policy "change_order_approvals_read" on change_order_approvals
  for select using (is_admin() or has_job_portal_access(job_id));

create or replace function trg_change_order_approvals_append_only()
returns trigger language plpgsql as $$
begin
  raise exception 'Change order approvals are a permanent record and cannot be changed';
end;
$$;
drop trigger if exists change_order_approvals_append_only on change_order_approvals;
create trigger change_order_approvals_append_only
  before update or delete on change_order_approvals
  for each row execute function trg_change_order_approvals_append_only();

create or replace function approve_change_order(
  target_co_id uuid,
  typed_name_in text,
  checkbox_accepted_in boolean,
  amount_seen_in numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  co change_orders%rowtype;
  existing change_order_approvals%rowtype;
  v_job_number text;
  v_customer text;
  v_name text := btrim(coalesce(typed_name_in, ''));
  v_ip text;
begin
  select * into co from change_orders where id = target_co_id;
  if co.id is null or not has_job_portal_access(co.job_id) then
    raise exception 'Not authorized';
  end if;

  -- A second confirm (double tap, retry) returns the first record unchanged.
  select * into existing from change_order_approvals where change_order_id = co.id;
  if existing.id is not null then
    return jsonb_build_object('already', true, 'approved_at', existing.approved_at, 'name', existing.typed_name);
  end if;

  if co.sent_at is null then raise exception 'This change order has not been sent yet'; end if;
  if co.declined_at is not null then raise exception 'This change order was declined and can no longer be approved'; end if;
  if coalesce(checkbox_accepted_in, false) is not true then raise exception 'Please confirm the box to approve'; end if;
  if char_length(v_name) < 2 then raise exception 'Please type your full name to approve'; end if;
  if amount_seen_in is distinct from co.amount then
    raise exception 'This change order was updated. Please reload and review it again.';
  end if;

  v_ip := nullif(btrim(split_part(coalesce(
    _request_header('x-forwarded-for'), _request_header('x-real-ip'), _request_header('cf-connecting-ip'), ''
  ), ',', 1)), '');

  insert into change_order_approvals (
    change_order_id, job_id, signer_user_id, signer_email, typed_name, checkbox_accepted,
    amount_approved, description_snapshot, is_mandatory, ip_address, user_agent
  ) values (
    co.id, co.job_id, auth.uid(), auth.jwt() ->> 'email', v_name, true,
    co.amount, co.description, co.is_mandatory, v_ip, left(_request_header('user-agent'), 500)
  );

  update change_orders set approved_at = now(), approved_by_name = v_name where id = co.id;

  select coalesce(job_number, estimate_number, ''), customer_name into v_job_number, v_customer from jobs where id = co.job_id;
  insert into notifications (message, job_id, owner_notify)
  values (format('%s approved %s on Job #%s%s.', coalesce(v_customer, 'The customer'),
    coalesce(nullif(trim(co.description), ''), 'a change order'), v_job_number,
    case when co.work_stopped then '. Work can resume' else '' end), co.job_id, true);

  return jsonb_build_object('already', false, 'approved_at', now(), 'name', v_name);
end;
$$;
grant execute on function approve_change_order(uuid, text, boolean, numeric) to authenticated;

-- Declining: a mandatory change order cannot be declined, and an approved
-- one is final. The check lives here so hiding the button is not the only guard.
create or replace function decline_change_order(target_co_id uuid, reason_in text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  co_job_id uuid;
  co_signed boolean;
  co_mandatory boolean;
  co_approved timestamptz;
begin
  select job_id, (co_signatures ? 'owner'), is_mandatory, approved_at
    into co_job_id, co_signed, co_mandatory, co_approved
    from change_orders where id = target_co_id;
  if co_job_id is null or not has_job_portal_access(co_job_id) then
    raise exception 'Not authorized';
  end if;
  if co_mandatory then
    raise exception 'This change order is required to continue the work and cannot be declined. Please call or message us with any questions.';
  end if;
  if co_signed or co_approved is not null then
    raise exception 'This change order has already been approved and can no longer be declined';
  end if;
  update change_orders set declined_at = now(), decline_reason = reason_in where id = target_co_id;
end;
$$;
grant execute on function decline_change_order(uuid, text) to authenticated;
