-- ═══════════════════════════════════════════════════════════════════════
-- Customer portal v3 foundation (portal-redesign-spec phases 0, 1 and 3).
--
-- 1. jobs.portal_slug: an opaque, customer-safe URL key, so portal links
--    never carry the internal job number. portal_project_name is the
--    customer-facing name (defaults to the project type).
-- 2. customer_portal_jobs(): the customer's project list with ONLY
--    customer-safe columns. The old portal ran select('*') on jobs, which
--    handed customers margin, cost and loss-reason columns through the
--    browser console. Staff accounts get no rows here on purpose, so an
--    admin login can never show a page full of other customers' jobs.
-- 3. portal_v3_enabled(): the switch (app_settings.feature_portal_v3,
--    off by default). Nothing changes for customers until it is turned on.
-- 4. job_updates.headline: the one sentence shown as the Now headline.
-- ═══════════════════════════════════════════════════════════════════════

alter table jobs add column if not exists portal_slug text;
alter table jobs add column if not exists portal_project_name text;

update jobs set portal_slug = substr(md5(gen_random_uuid()::text || id::text), 1, 10) where portal_slug is null;
create unique index if not exists jobs_portal_slug_key on jobs (portal_slug);

create or replace function trg_jobs_portal_slug()
returns trigger language plpgsql as $$
begin
  if new.portal_slug is null or new.portal_slug = '' then
    new.portal_slug := substr(md5(gen_random_uuid()::text || new.id::text), 1, 10);
  end if;
  return new;
end;
$$;
drop trigger if exists jobs_portal_slug on jobs;
create trigger jobs_portal_slug before insert on jobs for each row execute function trg_jobs_portal_slug();

alter table app_settings add column if not exists feature_portal_v3 boolean not null default false;

create or replace function portal_v3_enabled()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select feature_portal_v3 from app_settings where id = 1), false);
$$;
revoke all on function portal_v3_enabled() from public, anon;
grant execute on function portal_v3_enabled() to authenticated, service_role;

alter table job_updates add column if not exists headline text;

create or replace function customer_portal_jobs()
returns table (
  job_id uuid,
  slug text,
  project_name text,
  address text,
  stage text,
  start_date date,
  end_date date,
  expected_close date,
  contract_signed boolean,
  customer_name text,
  contract_price numeric,
  invoice_amount numeric,
  invoice_status text
)
language sql stable security definer set search_path = public as $$
  select
    j.id,
    j.portal_slug,
    coalesce(nullif(btrim(j.portal_project_name), ''), nullif(btrim(j.job_type), ''), 'Your project'),
    j.project_address,
    j.stage,
    j.scheduled_start_date,
    j.scheduled_end_date,
    j.expected_close_date,
    (j.contract_finalized_at is not null or coalesce(j.contract_signatures -> 'owner' ->> 'signature', '') <> ''),
    j.customer_name,
    f.contract_price,
    f.invoice_amount,
    f.invoice_status
  from jobs j
  left join job_financials f on f.job_id = j.id
  where has_job_portal_access(j.id)
    and not coalesce(is_admin(), false)
    and j.stage <> 'lost'
  order by j.created_at desc;
$$;
revoke all on function customer_portal_jobs() from public, anon;
grant execute on function customer_portal_jobs() to authenticated;
