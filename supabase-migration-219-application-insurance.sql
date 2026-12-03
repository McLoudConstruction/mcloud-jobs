-- Run after migration 218. Safe to re-run.
-- Insurance policies listed on a subcontractor application, kept on the
-- company once approved.
alter table subcontractor_applications add column if not exists insurance_agent_phone text;
alter table subcontractor_applications add column if not exists insurance_policies jsonb not null default '[]'::jsonb;
alter table companies add column if not exists insurance_policies jsonb not null default '[]'::jsonb;

-- Each policy can have its own agent, so an upload is credited to that one.
create or replace function submit_agent_compliance_doc(
  token_in uuid, doc_type_in text, storage_path_in text, file_name_in text,
  expires_at_in date, carrier_in text default null, policy_number_in text default null
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  o sub_onboarding%rowtype;
  c companies%rowtype;
  new_id uuid;
begin
  if not _is_trusted_context() then raise exception 'Not authorized'; end if;
  select * into o from sub_onboarding where upload_token = token_in for update;
  if o.company_id is null or o.token_expires_at < now() then raise exception 'This link has expired'; end if;
  if doc_type_in not in ('coi_gl', 'coi_wc', 'coi_auto') then raise exception 'Only insurance certificates can be sent here'; end if;
  if expires_at_in is null or expires_at_in < current_date then raise exception 'Enter an expiration date that has not passed'; end if;
  if storage_path_in is null or storage_path_in not like ('compliance/' || o.company_id::text || '/%') or storage_path_in like '%..%' then
    raise exception 'Invalid file';
  end if;
  if (select count(*) from sub_compliance_docs where company_id = o.company_id and status = 'pending_review') >= 12 then
    raise exception 'Several documents are already waiting for review';
  end if;
  select * into c from companies where id = o.company_id;
  insert into sub_compliance_docs (company_id, doc_type, storage_path, file_name, expires_at, carrier, policy_number, status, uploaded_by_kind, uploaded_by_email, notes)
  values (o.company_id, doc_type_in, storage_path_in, left(file_name_in, 300), expires_at_in, left(carrier_in, 200), left(policy_number_in, 100),
    'pending_review', 'sub', coalesce((select p ->> 'agent_email' from jsonb_array_elements(c.insurance_policies) p
      where 'coi_' || (p ->> 'type') = doc_type_in and p ->> 'agent_email' is not null limit 1), c.agent_email), 'Sent by the insurance agent')
  returning id into new_id;
  insert into notifications (message, source_id)
  values (c.company_name || ' uploaded ' || case when doc_type_in = 'coi_auto' then 'an ' else 'a ' end || _compliance_doc_label(doc_type_in) || ' for review (sent by their insurance agent).', c.id);
  return new_id;
end; $$;
