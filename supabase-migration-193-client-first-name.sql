-- 193: the client's first name on each job, copied from the linked contact, so
-- greetings never guess it by splitting a full name. Safe to run more than once.
begin;

alter table jobs add column if not exists client_first_name text;

-- The contact's first name, only when it belongs to the person named on the job.
create or replace function _contact_first_name(p_contact uuid, p_job_person text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select btrim(c.first_name)
  from contacts c
  where c.id = p_contact
    and coalesce(btrim(c.first_name), '') <> ''
    and (
      coalesce(btrim(p_job_person), '') = ''
      or position(lower(btrim(c.first_name)) || ' ' in lower(btrim(p_job_person)) || ' ') = 1
    )
$$;
revoke all on function _contact_first_name(uuid, text) from public, anon, authenticated;

create or replace function trg_jobs_client_first_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.client_first_name := _contact_first_name(new.contact_id, coalesce(nullif(btrim(new.customer_contact), ''), new.customer_name));
  return new;
end;
$$;
revoke all on function trg_jobs_client_first_name() from public, anon, authenticated;

drop trigger if exists jobs_client_first_name on jobs;
create trigger jobs_client_first_name
  before insert or update of contact_id, customer_contact, customer_name on jobs
  for each row execute function trg_jobs_client_first_name();

-- A corrected first name on the contact carries to their jobs. A job that cannot
-- be updated must never stop the contact from saving.
create or replace function trg_contacts_client_first_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  j record;
begin
  for j in select id, coalesce(nullif(btrim(customer_contact), ''), customer_name) as person from jobs where contact_id = new.id loop
    begin
      update jobs set client_first_name = _contact_first_name(new.id, j.person) where id = j.id;
    exception when others then
      null;
    end;
  end loop;
  return new;
end;
$$;
revoke all on function trg_contacts_client_first_name() from public, anon, authenticated;

drop trigger if exists contacts_client_first_name on contacts;
create trigger contacts_client_first_name
  after update of first_name on contacts
  for each row when (old.first_name is distinct from new.first_name)
  execute function trg_contacts_client_first_name();

-- Fill existing jobs. A job that refuses an update is left blank, which only
-- means it is greeted by full name.
do $$
declare
  j record;
begin
  for j in select id, contact_id, coalesce(nullif(btrim(customer_contact), ''), customer_name) as person
           from jobs where contact_id is not null and client_first_name is null loop
    begin
      update jobs set client_first_name = _contact_first_name(j.contact_id, j.person)
      where id = j.id and _contact_first_name(j.contact_id, j.person) is not null;
    exception when others then
      raise notice 'Job % left without a first name: %', j.id, sqlerrm;
    end;
  end loop;
end $$;

commit;
