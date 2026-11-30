-- McLoud Jobs signature record check. READ ONLY: a single SELECT that changes nothing.
-- Lists signature records made without a signed in person, or pointing at a document
-- or job that does not exist. A row here is something to look at, not proof of tampering.
with docs(id) as (
  select id from public.jobs
  union all select id from public.change_orders
  union all select id from public.lien_waivers
  union all select id from public.pay_applications
  union all select id from public.work_orders
  union all select id from public.estimate_approvals
  union all select id from public.proposals
),
checked as (
  select s.signed_at, s.document_type, s.signer_role, s.event_type, s.signer_name,
         concat_ws('; ',
           case when s.signer_user_id is null then 'no signed in person' end,
           case when s.document_id is null or not exists (select 1 from docs d where d.id = s.document_id)
                then 'document not found' end,
           case when s.job_id is not null and not exists (select 1 from public.jobs j where j.id = s.job_id)
                then 'job not found' end) as reason
  from public.signature_events s
)
select '0 total records' as reason, count(*)::text as records, null::timestamptz as signed_at,
       null::text as document_type, null::text as signer_role, null::text as event_type, null::text as signer_name
from checked
union all
select '0 flagged', count(*)::text, null, null, null, null, null from checked where reason <> ''
union all
select reason, null, signed_at, document_type, signer_role, event_type, signer_name
from checked where reason <> ''
order by 1, 3;
