-- 199: one signature. The customer makes their picks, confirms their email with
-- a code, reads the contract (with the Notice to Owner) and signs once. That
-- signature approves the estimate, signs the contract and drafts the deposit
-- invoice. Behind the switch feature_sign_once, off until turned on.
-- Run after 198. Safe to re-run. Rollback: rollback/supabase-migration-199-rollback.sql
begin;

alter table app_settings add column if not exists feature_sign_once boolean not null default false;
-- Who signs, when it is not the job's main contact (commercial jobs).
alter table jobs add column if not exists signer_name text;
alter table jobs add column if not exists signer_email text;

-- Emailed codes and the short pass they unlock. Only the server reads these.
create table if not exists estimate_sign_codes (
  id uuid primary key default gen_random_uuid(),
  share_link_id uuid not null references share_links(id) on delete cascade,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  pass_hash text,
  pass_expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists estimate_sign_codes_link_idx on estimate_sign_codes (share_link_id, created_at desc);
alter table estimate_sign_codes enable row level security;
revoke all on estimate_sign_codes from anon, authenticated;

create or replace function sign_once_enabled()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select feature_sign_once from app_settings where id = 1), false);
$$;
revoke all on function sign_once_enabled() from public, anon;
grant execute on function sign_once_enabled() to authenticated, service_role;

create or replace function job_signer_email(target_job_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select lower(trim(coalesce(nullif(trim(signer_email), ''), nullif(trim(customer_email), ''), nullif(trim(billing_email), ''))))
  from jobs where id = target_job_id;
$$;
revoke all on function job_signer_email(uuid) from public, anon, authenticated;
grant execute on function job_signer_email(uuid) to service_role;

-- When a signer is named, nobody else on the job can approve or sign online.
create or replace function trg_named_signer_only()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  named text;
  who text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
begin
  if auth.uid() is null or coalesce(is_admin(), false) then return new; end if;
  if tg_table_name = 'estimate_approvals' then
    select lower(trim(signer_email)) into named from jobs where id = new.job_id;
  else
    if (new.contract_signatures -> 'owner') is not distinct from (old.contract_signatures -> 'owner') then return new; end if;
    named := lower(trim(new.signer_email));
  end if;
  if coalesce(named, '') <> '' and who <> named then
    raise exception 'Only the named signer can sign for this project';
  end if;
  return new;
end;
$$;
drop trigger if exists aa_named_signer_only on jobs;
create trigger aa_named_signer_only before update of contract_signatures on jobs
  for each row execute function trg_named_signer_only();
drop trigger if exists aa_named_signer_only on estimate_approvals;
create trigger aa_named_signer_only before insert on estimate_approvals
  for each row execute function trg_named_signer_only();

-- A customer cannot change who the signer is.
create or replace function trg_keep_signer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not coalesce(is_admin(), false)
     and (new.signer_email is distinct from old.signer_email or new.signer_name is distinct from old.signer_name) then
    raise exception 'Not authorized';
  end if;
  return new;
end;
$$;
drop trigger if exists aa_keep_signer on jobs;
create trigger aa_keep_signer before update of signer_email, signer_name on jobs
  for each row execute function trg_keep_signer();

-- Saves the picks with the same functions the portal has always used, then
-- locks them. The caller must already hold portal access to the job.
create or replace function _apply_sign_picks(target_job_id uuid, choice_id uuid, option_ids uuid[], target_proposal_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  p proposals%rowtype;
  g record;
begin
  select * into j from jobs where id = target_job_id;
  if target_proposal_id is not null then
    select * into p from proposals where id = target_proposal_id and job_id = target_job_id and sent_at is not null;
    if not found then raise exception 'That version of the estimate is not available to sign'; end if;
    update jobs set selected_proposal_id = p.id, scope_items = p.scope_items, additional_terms = p.additional_terms,
      estimate_groups_submitted_at = coalesce(estimate_groups_submitted_at, now())
    where id = target_job_id;
    update job_financials set contract_price = p.contract_price where job_id = target_job_id;
    return;
  end if;
  if j.estimate_groups_submitted_at is not null then return; end if;
  if not (exists (select 1 from estimate_groups where job_id = target_job_id)
      or (j.estimate_mode = 'multi' and exists (select 1 from estimate_scope_options where job_id = target_job_id))) then
    return;
  end if;
  if j.estimate_mode = 'multi' then
    if choice_id is null then raise exception 'Please pick one of the Choices first'; end if;
    perform pick_scope_option(target_job_id, choice_id);
  end if;
  for g in select id, included from estimate_groups
           where job_id = target_job_id and coalesce(is_general_conditions, false) = false loop
    if g.included is distinct from (g.id = any(coalesce(option_ids, '{}'::uuid[]))) then
      perform toggle_estimate_alternate(g.id, g.id = any(coalesce(option_ids, '{}'::uuid[])));
    end if;
  end loop;
  perform submit_estimate_groups(target_job_id);
end;
$$;
revoke all on function _apply_sign_picks(uuid, uuid, uuid[], uuid) from public, anon, authenticated;

-- What the contract will say for these picks. Works the picks through and then
-- undoes every change, so looking never alters the job.
create or replace function _preview_contract(target_job_id uuid, choice_id uuid, option_ids uuid[], target_proposal_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  settings jsonb;
  total numeric;
  terms jsonb;
  draws jsonb;
  stones jsonb;
  doc jsonb;
  zone text;
  sent timestamptz;
  until_day date;
begin
  select * into j from jobs where id = target_job_id;
  if not found then raise exception 'Project not found'; end if;
  if j.contract_finalized_at is not null or (j.contract_signatures -> 'owner' ->> 'signature') is not null then
    raise exception 'The contract for this project is already signed';
  end if;
  if exists (select 1 from estimate_approvals where job_id = target_job_id and status = 'active') then
    raise exception 'This estimate is already approved. Sign in to your portal to sign the contract';
  end if;
  select to_jsonb(s) into settings from app_settings s where id = 1;
  select sent_at into sent from proposals where id = target_proposal_id and job_id = target_job_id;
  sent := coalesce(sent, j.proposal_sent_at);
  if sent is null then raise exception 'This estimate has not been sent to you yet'; end if;
  zone := coalesce(nullif(settings ->> 'timezone', ''), 'America/Chicago');
  until_day := coalesce(j.estimate_valid_until, (sent at time zone zone)::date
    + coalesce(nullif(j.estimate_valid_days, 0), nullif(settings ->> 'default_estimate_valid_days', '')::int, 30));
  if until_day < (now() at time zone zone)::date then
    raise exception 'This estimate has expired. Please contact us to confirm pricing';
  end if;

  begin
    perform _apply_sign_picks(target_job_id, choice_id, option_ids, target_proposal_id);
    select * into j from jobs where id = target_job_id;
    select round(contract_price, 2) into total from job_financials where job_id = target_job_id;
    if total is null or total <= 0 then raise exception 'This estimate does not have a price yet'; end if;
    -- The same order of preference approve_estimate uses.
    terms := case
      when coalesce(j.payment_terms ->> 'kind', '') <> '' then j.payment_terms
      when coalesce(settings -> ('default_payment_terms_' || coalesce(j.project_type, 'residential')) ->> 'kind', '') <> ''
        then settings -> ('default_payment_terms_' || coalesce(j.project_type, 'residential'))
      when j.project_type = 'commercial' then '{"kind":"net_days","net_days":30}'::jsonb
      else '{"kind":"deposit_percent","deposit_percent":50}'::jsonb
    end;
    draws := estimate_payment_schedule(terms, total);
    stones := case when jsonb_typeof(j.milestones) = 'array' and jsonb_array_length(j.milestones) > 0 then j.milestones
      else (select coalesce(jsonb_agg(jsonb_build_object('desc', d ->> 'label',
              'amount', '$' || regexp_replace(to_char((d ->> 'amount')::numeric, 'FM999,999,999,990.00'), '\.00$', ''))), '[]'::jsonb)
            from jsonb_array_elements(draws) d) end;
    -- Only what the contract itself prints.
    doc := jsonb_build_object(
      'project_number', j.project_number, 'project_type', j.project_type, 'customer_name', j.customer_name,
      'customer_contact', j.customer_contact, 'billing_address', j.billing_address, 'project_address', j.project_address,
      'description', j.description, 'scope_items', j.scope_items, 'additional_terms', j.additional_terms,
      'governing_state', j.governing_state, 'milestones', stones, 'contract_price', total);
    raise exception using errcode = 'ZZ001';
  exception when sqlstate 'ZZ001' then null;
  end;

  return jsonb_build_object('job', doc, 'total', total, 'schedule', draws, 'terms', terms,
    'digest', md5(jsonb_build_object('job', doc, 'terms', terms)::text));
end;
$$;
revoke all on function _preview_contract(uuid, uuid, uuid[], uuid) from public, anon, authenticated;

-- The one signature. Everything below happens together or not at all.
create or replace function _sign_contract(
  target_job_id uuid, signature_payload jsonb, choice_id uuid, option_ids uuid[],
  expected_digest text, document_in jsonb, target_proposal_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  preview jsonb;
  approval uuid;
  a estimate_approvals%rowtype;
  j jobs%rowtype;
  contract_sig jsonb;
begin
  if not sign_once_enabled() then raise exception 'Online signing is not available'; end if;
  perform 1 from jobs where id = target_job_id for update;
  preview := _preview_contract(target_job_id, choice_id, option_ids, target_proposal_id);
  if expected_digest is distinct from preview ->> 'digest' then
    raise exception 'The contract changed while you were reading it. Please reload and review it again';
  end if;

  if target_proposal_id is null then
    perform _apply_sign_picks(target_job_id, choice_id, option_ids, null);
  end if;
  approval := approve_estimate(target_job_id, signature_payload, 'mo-429.012-v1', true,
    (preview ->> 'total')::numeric, document_in, target_proposal_id);
  select * into a from estimate_approvals where id = approval;

  -- The deposit invoice waits for staff to send it.
  if a.deposit_invoice_id is not null then
    update invoices set status = 'not_sent', sent_at = null, invoiced_at = null
    where id = a.deposit_invoice_id and status = 'sent';
  end if;

  select * into j from jobs where id = target_job_id;
  contract_sig := case when j.governing_state = 'Kansas' then signature_payload
    else signature_payload || jsonb_build_object('notice_version', 'mo-429.012-v1') end;
  perform save_contract_owner_signature(target_job_id => target_job_id, signature_payload => contract_sig);
  perform submit_customer_contract(target_job_id => target_job_id);

  select * into j from jobs where id = target_job_id;
  if (j.contract_signatures -> 'owner' ->> 'signature') is null or j.contract_finalized_at is null then
    raise exception 'The contract could not be completed. Please contact us';
  end if;

  -- One clear notice for staff in place of the approval notice.
  delete from notifications where job_id = target_job_id and created_at = now()
    and (message like '%approved their estimate%' or message like '%contract was submitted%');
  insert into notifications (job_id, message)
  values (target_job_id, 'Project #' || coalesce(j.project_number, '') || ' (' || coalesce(j.customer_name, 'customer')
    || ') signed their contract for $' || to_char(a.total, 'FM999,999,999,990.00') || '.'
    || case when a.deposit_invoice_id is not null then ' The deposit invoice is drafted. Send it from Money.' else '' end);

  return jsonb_build_object('ok', true, 'job_id', target_job_id, 'approval_id', approval,
    'deposit_invoice_id', a.deposit_invoice_id, 'total', a.total,
    'signer_name', coalesce(nullif(j.signer_name, ''), j.customer_contact, j.customer_name));
end;
$$;
revoke all on function _sign_contract(uuid, jsonb, uuid, uuid[], text, jsonb, uuid) from public, anon, authenticated;

-- ── Signed in customers ──
create or replace function portal_preview_contract(target_job_id uuid, choice_id uuid default null, option_ids uuid[] default null, target_proposal_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare named text;
begin
  if auth.uid() is null or not has_job_portal_access(target_job_id) then raise exception 'Not authorized'; end if;
  if not sign_once_enabled() then raise exception 'Online signing is not available'; end if;
  select lower(trim(signer_email)) into named from jobs where id = target_job_id;
  if coalesce(named, '') <> '' and named <> lower(trim(coalesce(auth.jwt() ->> 'email', ''))) then
    raise exception 'Only the named signer can sign for this project';
  end if;
  return _preview_contract(target_job_id, choice_id, option_ids, target_proposal_id);
end;
$$;
revoke all on function portal_preview_contract(uuid, uuid, uuid[], uuid) from public, anon;
grant execute on function portal_preview_contract(uuid, uuid, uuid[], uuid) to authenticated;

create or replace function portal_sign_contract(target_job_id uuid, signature_payload jsonb, expected_digest text, document_in jsonb,
  choice_id uuid default null, option_ids uuid[] default null, target_proposal_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform portal_preview_contract(target_job_id, choice_id, option_ids, target_proposal_id);
  return _sign_contract(target_job_id, signature_payload, choice_id, option_ids, expected_digest, document_in, target_proposal_id);
end;
$$;
revoke all on function portal_sign_contract(uuid, jsonb, text, jsonb, uuid, uuid[], uuid) from public, anon;
grant execute on function portal_sign_contract(uuid, jsonb, text, jsonb, uuid, uuid[], uuid) to authenticated;

-- ── The no login link (server only) ──
-- Returns the link when it can be signed from, otherwise raises.
create or replace function _signable_link(token_in text)
returns share_links language plpgsql security definer set search_path = public as $$
declare l share_links%rowtype;
begin
  select * into l from share_links where token = token_in;
  if not found or l.revoked_at is not null or l.expires_at < now() or l.kind <> 'proposal' then
    raise exception 'This link cannot be used to sign';
  end if;
  if not sign_once_enabled() then raise exception 'Online signing is not available'; end if;
  return l;
end;
$$;
revoke all on function _signable_link(text) from public, anon, authenticated;

-- Stores a new code. Limited to five an hour for each link.
create or replace function link_new_code(token_in text, code_hash_in text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l share_links%rowtype := _signable_link(token_in);
  who text := job_signer_email(l.job_id);
begin
  if coalesce(who, '') = '' then return jsonb_build_object('error', 'There is no email on file to send a code to. Please contact us'); end if;
  if (select count(*) from estimate_sign_codes where share_link_id = l.id and created_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('error', 'Too many codes were requested. Please wait an hour and try again');
  end if;
  insert into estimate_sign_codes (share_link_id, email, code_hash, expires_at)
  values (l.id, who, code_hash_in, now() + interval '15 minutes');
  return jsonb_build_object('email', who, 'job_id', l.job_id);
end;
$$;

-- Wrong guesses are counted, so this answers with an error and does not raise.
create or replace function link_check_code(token_in text, code_hash_in text, pass_hash_in text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l share_links%rowtype := _signable_link(token_in);
  c estimate_sign_codes%rowtype;
begin
  select * into c from estimate_sign_codes where share_link_id = l.id order by created_at desc, id limit 1 for update;
  if not found or c.pass_hash is not null or c.expires_at < now() then
    return jsonb_build_object('error', 'That code has expired. Please send a new one');
  end if;
  if c.attempts >= 5 then return jsonb_build_object('error', 'Too many tries. Please send a new code'); end if;
  if c.code_hash <> code_hash_in then
    update estimate_sign_codes set attempts = attempts + 1 where id = c.id;
    return jsonb_build_object('error', 'That code is not right');
  end if;
  update estimate_sign_codes set pass_hash = pass_hash_in, pass_expires_at = now() + interval '2 hours' where id = c.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Checks the pass, then acts as the signer for the rest of this transaction.
create or replace function _act_as_signer(token_in text, pass_hash_in text)
returns share_links language plpgsql security definer set search_path = public as $$
declare
  l share_links%rowtype := _signable_link(token_in);
  c estimate_sign_codes%rowtype;
begin
  select * into c from estimate_sign_codes
  where share_link_id = l.id and pass_hash = pass_hash_in and pass_expires_at > now();
  if not found or c.email is distinct from job_signer_email(l.job_id) then
    raise exception 'Please confirm your email again';
  end if;
  -- Proof of the email address gives portal access to this one project.
  update job_portal_access set portal_access = true where job_id = l.job_id and lower(trim(email)) = c.email;
  if not found then
    insert into job_portal_access (job_id, email, name, portal_access, notify)
    select l.job_id, c.email, coalesce(nullif(signer_name, ''), customer_contact, customer_name), true, true from jobs where id = l.job_id;
  end if;
  -- The signature record shows the link used and the confirmed address.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', l.id, 'email', c.email, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', l.id::text, true);
  perform set_config('request.jwt.claim.email', c.email, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  return l;
end;
$$;
revoke all on function _act_as_signer(text, text) from public, anon, authenticated;

create or replace function link_preview_contract(token_in text, pass_hash_in text, choice_id uuid default null, option_ids uuid[] default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l share_links%rowtype;
  claims text := current_setting('request.jwt.claims', true);
  result jsonb;
begin
  -- A preview changes nothing, including portal access.
  begin
    l := _act_as_signer(token_in, pass_hash_in);
    result := _preview_contract(l.job_id, choice_id, option_ids, l.proposal_id);
    raise exception using errcode = 'ZZ002';
  exception when sqlstate 'ZZ002' then null;
  end;
  return result;
end;
$$;

create or replace function link_sign_contract(token_in text, pass_hash_in text, signature_payload jsonb, expected_digest text,
  document_in jsonb, choice_id uuid default null, option_ids uuid[] default null, signer_headers jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l share_links%rowtype;
  result jsonb;
  who text;
begin
  l := _act_as_signer(token_in, pass_hash_in);
  who := job_signer_email(l.job_id);
  -- The request comes through our server, so the signer's own network address
  -- and browser are passed along for the signature record.
  if signer_headers is not null then perform set_config('request.headers', signer_headers::text, true); end if;
  result := _sign_contract(l.job_id, signature_payload, choice_id, option_ids, expected_digest, document_in, l.proposal_id);
  delete from estimate_sign_codes where share_link_id = l.id;
  return result || jsonb_build_object('signer_email', who);
end;
$$;

revoke all on function link_new_code(text, text) from public, anon, authenticated;
revoke all on function link_check_code(text, text, text) from public, anon, authenticated;
revoke all on function link_preview_contract(text, text, uuid, uuid[]) from public, anon, authenticated;
revoke all on function link_sign_contract(text, text, jsonb, text, jsonb, uuid, uuid[], jsonb) from public, anon, authenticated;
grant execute on function link_new_code(text, text) to service_role;
grant execute on function link_check_code(text, text, text) to service_role;
grant execute on function link_preview_contract(text, text, uuid, uuid[]) to service_role;
grant execute on function link_sign_contract(text, text, jsonb, text, jsonb, uuid, uuid[], jsonb) to service_role;

commit;
