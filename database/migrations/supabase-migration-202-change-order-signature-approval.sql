-- ═══════════════════════════════════════════════════════════════════════
-- Change order approval now takes a drawn signature as well as the typed
-- name and the checkbox, so there is a signature image plus the audit
-- record if an approval is ever disputed. Replaces the migration 201
-- version of approve_change_order. Also tracks the emailed approval copy.
-- ═══════════════════════════════════════════════════════════════════════

alter table change_orders add column if not exists approval_email_sent_at timestamptz;

drop function if exists approve_change_order(uuid, text, boolean, numeric);

create or replace function approve_change_order(
  target_co_id uuid,
  signature_payload jsonb,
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
  v_name text := btrim(coalesce(signature_payload ->> 'name', ''));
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
  if signature_payload is null or coalesce(signature_payload ->> 'signature', '') = '' then
    raise exception 'Please draw your signature to approve';
  end if;
  if amount_seen_in is distinct from co.amount then
    raise exception 'This change order was updated. Please reload and review it again.';
  end if;

  v_ip := nullif(btrim(split_part(coalesce(
    _request_header('x-forwarded-for'), _request_header('x-real-ip'), _request_header('cf-connecting-ip'), ''
  ), ',', 1)), '');

  -- The signature goes through the existing audit trigger, which validates
  -- the image and logs it. The change order approved notification comes from
  -- the existing trigger on the signature.
  update change_orders
    set co_signatures = coalesce(co_signatures, '{}'::jsonb) || jsonb_build_object('owner', signature_payload || jsonb_build_object('document_version', 2)),
        approved_at = now(),
        approved_by_name = v_name
    where id = co.id;

  insert into change_order_approvals (
    change_order_id, job_id, signer_user_id, signer_email, typed_name, checkbox_accepted,
    amount_approved, description_snapshot, is_mandatory, ip_address, user_agent
  ) values (
    co.id, co.job_id, auth.uid(), auth.jwt() ->> 'email', v_name, true,
    co.amount, co.description, co.is_mandatory, v_ip, left(_request_header('user-agent'), 500)
  );

  return jsonb_build_object('already', false, 'approved_at', now(), 'name', v_name);
end;
$$;
grant execute on function approve_change_order(uuid, jsonb, boolean, numeric) to authenticated;
