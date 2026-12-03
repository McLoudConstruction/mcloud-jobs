-- Work orders get a title and separate notes.
-- `description` stays as the short title (lists, job costs and the customer
-- progress line already read it). `sub_notes` is optional instructions for
-- the subcontractor and is never exposed to the customer portal.
alter table work_orders add column if not exists sub_notes text;

-- Same view as migration 210 with sub_notes added at the end, which
-- "create or replace" allows without dropping it or its grants.
create or replace view sub_work_orders as
select
  wo.id, wo.job_id, wo.company_id, wo.trade, wo.description,
  case when m.admin or wo.status not in ('invoiced', 'paid') then wo.status else 'completed' end as status,
  wo.issued_at, wo.sent_at, wo.due_date, wo.included_scope_items, wo.created_at,
  wo.accepted_at, wo.declined_at, wo.decline_reason, wo.field_progress,
  case when m.admin then wo.sub_signature end as sub_signature,
  case when m.admin then wo.amount end as amount,
  case when m.admin then wo.invoiced_amount end as invoiced_amount,
  case when m.admin then wo.paid_at end as paid_at,
  case when m.admin then wo.sub_invoice_storage_path end as sub_invoice_storage_path,
  case when m.admin then wo.sub_invoice_filename end as sub_invoice_filename,
  case when m.admin then wo.sub_invoice_uploaded_at end as sub_invoice_uploaded_at,
  m.admin as viewer_is_admin,
  wo.status in ('accepted', 'completed') as progress_open,
  wo.sub_notes
from work_orders wo
cross join lateral (select is_sub_portal_admin(wo.company_id) as admin) m
where wo.status <> 'draft' and is_sub_portal_member(wo.company_id);
