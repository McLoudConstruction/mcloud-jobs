-- 224: photos and a completed work note on invoices. A client can see a chosen
-- photo only once the invoice it is on has gone out. Safe to run more than once.
-- Rollback: rollback/supabase-migration-224-rollback.sql
begin;

create table if not exists invoice_proofs (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  -- Empty for the single invoice kept on the job.
  invoice_id uuid references invoices(id) on delete cascade,
  completed_on date,
  summary text,
  photo_ids uuid[] not null default '{}',
  updated_by_email text default (auth.jwt() ->> 'email'),
  updated_at timestamptz not null default now(),
  constraint invoice_proofs_photo_limit check (cardinality(photo_ids) <= 20)
);
create unique index if not exists invoice_proofs_invoice_key on invoice_proofs (invoice_id) where invoice_id is not null;
create unique index if not exists invoice_proofs_single_key on invoice_proofs (job_id) where invoice_id is null;

-- Has the invoice this belongs to been sent?
create or replace function invoice_proof_sent(target_job_id uuid, target_invoice_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when target_invoice_id is null then exists (
      select 1 from job_financials f where f.job_id = target_job_id and f.invoice_status in ('sent', 'paid'))
    else exists (
      select 1 from invoices i where i.id = target_invoice_id and i.job_id = target_job_id and i.status <> 'not_sent')
  end;
$$;

-- Is this photo on a sent invoice for its own job?
create or replace function photo_on_sent_invoice(target_photo_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from job_photos jp
    join invoice_proofs p on p.job_id = jp.job_id and jp.id = any (p.photo_ids)
    where jp.id = target_photo_id and invoice_proof_sent(p.job_id, p.invoice_id));
$$;

revoke all on function invoice_proof_sent(uuid, uuid) from public, anon;
revoke all on function photo_on_sent_invoice(uuid) from public, anon;
grant execute on function invoice_proof_sent(uuid, uuid) to authenticated;
grant execute on function photo_on_sent_invoice(uuid) to authenticated;

alter table invoice_proofs enable row level security;
drop policy if exists "Staff manage invoice proofs" on invoice_proofs;
create policy "Staff manage invoice proofs" on invoice_proofs for all using (is_admin()) with check (is_admin());
drop policy if exists "Customers read proof on sent invoices" on invoice_proofs;
create policy "Customers read proof on sent invoices" on invoice_proofs for select
  using (has_job_portal_access(job_id) and invoice_proof_sent(job_id, invoice_id));

drop policy if exists "Customers view photos on sent invoices" on job_photos;
create policy "Customers view photos on sent invoices" on job_photos for select
  using (has_job_portal_access(job_id) and photo_on_sent_invoice(id));

drop policy if exists "Customers view invoice photo files" on storage.objects;
create policy "Customers view invoice photo files" on storage.objects for select using (
  bucket_id in ('job-photos', 'subcontractor-docs')
  and exists (
    select 1 from job_photos jp
    where jp.source_bucket = storage.objects.bucket_id
      and storage.objects.name in (jp.storage_path, jp.thumb_path)
      and has_job_portal_access(jp.job_id)
      and photo_on_sent_invoice(jp.id))
);

commit;
