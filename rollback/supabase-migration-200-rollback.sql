-- Rolls back 200. This drops the recorded dates and contract choices. Uploaded
-- files stay in the job-contracts bucket.
begin;
drop trigger if exists ab_client_contract_no_signature on jobs;
drop trigger if exists ab_keep_outside_fields on jobs;
drop function if exists trg_client_contract_no_signature();
drop function if exists trg_keep_outside_fields();
drop policy if exists "Staff can manage client contract files" on storage.objects;
alter table jobs drop constraint if exists jobs_contract_source_check;
alter table jobs drop column if exists estimate_sent_outside_at;
alter table jobs drop column if exists contract_source;
alter table jobs drop column if exists client_contract_reference;
alter table jobs drop column if exists client_contract_path;
alter table jobs drop column if exists client_contract_name;
alter table jobs drop column if exists notice_to_owner_given_on;
commit;
