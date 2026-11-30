-- 200: recording an estimate sent outside the platform, and jobs signed on the
-- client's own contract. Additive and safe to run more than once.
-- Rollback: rollback/supabase-migration-200-rollback.sql
begin;

alter table jobs add column if not exists estimate_sent_outside_at timestamptz;
alter table jobs add column if not exists contract_source text;
alter table jobs add column if not exists client_contract_reference text;
alter table jobs add column if not exists client_contract_path text;
alter table jobs add column if not exists client_contract_name text;
alter table jobs add column if not exists notice_to_owner_given_on date;

alter table jobs drop constraint if exists jobs_contract_source_check;
alter table jobs add constraint jobs_contract_source_check check (contract_source is null or contract_source = 'client');

-- Their contract files. Staff only.
insert into storage.buckets (id, name, public, file_size_limit)
values ('job-contracts', 'job-contracts', false, 26214400)
on conflict (id) do nothing;

drop policy if exists "Staff can manage client contract files" on storage.objects;
create policy "Staff can manage client contract files" on storage.objects for all
  using (bucket_id = 'job-contracts' and is_admin())
  with check (bucket_id = 'job-contracts' and is_admin());

-- Nobody signs our contract on a job that is on the client's.
create or replace function trg_client_contract_no_signature()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.contract_source = 'client'
     and (new.contract_signatures -> 'owner' ->> 'signature') is not null
     and (new.contract_signatures -> 'owner') is distinct from (old.contract_signatures -> 'owner') then
    raise exception 'This project is under the client''s own contract';
  end if;
  return new;
end;
$$;
drop trigger if exists ab_client_contract_no_signature on jobs;
create trigger ab_client_contract_no_signature before update of contract_signatures on jobs
  for each row execute function trg_client_contract_no_signature();

-- Only staff change these.
create or replace function trg_keep_outside_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not coalesce(is_admin(), false) then
    new.estimate_sent_outside_at := old.estimate_sent_outside_at;
    new.contract_source := old.contract_source;
    new.client_contract_reference := old.client_contract_reference;
    new.client_contract_path := old.client_contract_path;
    new.client_contract_name := old.client_contract_name;
    new.notice_to_owner_given_on := old.notice_to_owner_given_on;
  end if;
  return new;
end;
$$;
drop trigger if exists ab_keep_outside_fields on jobs;
create trigger ab_keep_outside_fields before update on jobs
  for each row execute function trg_keep_outside_fields();

commit;
