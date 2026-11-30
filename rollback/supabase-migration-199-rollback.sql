-- Undo 199. Signed contracts, approvals and invoices stay. Named signers and
-- unused signing codes are removed with their columns and table.
begin;
drop trigger if exists aa_named_signer_only on jobs;
drop trigger if exists aa_named_signer_only on estimate_approvals;
drop trigger if exists aa_keep_signer on jobs;
drop function if exists trg_named_signer_only();
drop function if exists trg_keep_signer();
drop function if exists link_sign_contract(text, text, jsonb, text, jsonb, uuid, uuid[], jsonb);
drop function if exists link_preview_contract(text, text, uuid, uuid[]);
drop function if exists link_check_code(text, text, text);
drop function if exists link_new_code(text, text);
drop function if exists _act_as_signer(text, text);
drop function if exists _signable_link(text);
drop function if exists portal_sign_contract(uuid, jsonb, text, jsonb, uuid, uuid[], uuid);
drop function if exists portal_preview_contract(uuid, uuid, uuid[], uuid);
drop function if exists _sign_contract(uuid, jsonb, uuid, uuid[], text, jsonb, uuid);
drop function if exists _preview_contract(uuid, uuid, uuid[], uuid);
drop function if exists _apply_sign_picks(uuid, uuid, uuid[], uuid);
drop function if exists job_signer_email(uuid);
drop function if exists sign_once_enabled();
drop table if exists estimate_sign_codes;
alter table jobs drop column if exists signer_email;
alter table jobs drop column if exists signer_name;
alter table app_settings drop column if exists feature_sign_once;
commit;
