-- Removes invoice photos and completed work notes. The photos themselves stay.
begin;
drop policy if exists "Customers view invoice photo files" on storage.objects;
drop policy if exists "Customers view photos on sent invoices" on job_photos;
drop table if exists invoice_proofs;
drop function if exists photo_on_sent_invoice(uuid);
drop function if exists invoice_proof_sent(uuid, uuid);
commit;
