-- Jobs created with billing parts but no one line billing address get the line
-- filled in, so contracts and invoices print it. Safe to run more than once.
update jobs
set billing_address = concat_ws(', ',
  nullif(concat_ws(' ', nullif(trim(billing_street), ''), nullif(trim(billing_unit), '')), ''),
  nullif(trim(billing_city), ''),
  nullif(concat_ws(' ', nullif(trim(billing_state), ''), nullif(trim(billing_zip), '')), ''))
where coalesce(trim(billing_address), '') = ''
  and coalesce(trim(billing_street), '') <> '';
