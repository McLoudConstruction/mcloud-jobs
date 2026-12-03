-- Run after migration 217. Safe to re-run.
--
-- SUBCONTRACTOR DOCUMENT ONBOARDING
-- Approving a subcontractor now opens their portal, asks for every document,
-- has them sign the subcontractor agreement, lets their insurance agent send
-- certificates through a private link, follows up on its own, and blocks work
-- orders (with an override) until the file is complete.

alter table companies add column if not exists compliance_extra_types text[] not null default '{}';
alter table companies add column if not exists agent_name text;
alter table companies add column if not exists agent_email text;
alter table subcontractor_applications add column if not exists insurance_agent_name text;
alter table subcontractor_applications add column if not exists insurance_agent_email text;
alter table subcontractor_applications add column if not exists has_license boolean;

alter table app_settings add column if not exists sub_agreement_text text;
alter table app_settings add column if not exists sub_agreement_version integer not null default 1;
update app_settings set sub_agreement_text = $agreement$This agreement is between McLoud Contracting, LLC, doing business as McLoud Construction ("Contractor"), and the business named above ("Subcontractor"). It is effective on the date Subcontractor signs.

These terms apply to every work order. Job specific scope, price and dates are stated in each work order.

## 1. How this agreement works
This agreement sets the terms for all work Subcontractor performs for Contractor. It does not promise any amount of work. Each job is assigned by a written or electronic work order stating the project, scope, price and schedule. A work order is binding once Subcontractor accepts it or starts the work. If a work order conflicts with this agreement, this agreement controls unless the work order names the section it changes and Contractor approves that change in writing.

## 2. Performance of the work
Subcontractor will furnish the labor, supervision, tools, equipment and materials the work order requires, unless it states otherwise. Work must be done in a good and workmanlike manner and must follow the plans, specifications, manufacturer instructions, applicable codes and permits. Subcontractor will inspect the areas and prior work it depends on, and report problems before covering or building on them. Subcontractor accepts toward Contractor the same duties for its scope that Contractor owes the owner under the project contract, to the extent Subcontractor has been given those terms.

## 3. Schedule
Subcontractor will meet the work order dates, coordinate with other trades, and tell Contractor promptly in writing of anything that may cause delay. If Subcontractor falls behind for reasons within its control, it will add workers or hours at its own cost. For delay Subcontractor did not cause, its remedy is a reasonable extension of time and any added cost approved by change order under Section 5.

## 4. Price and payment
(a) Contractor will pay the price stated in the work order for work properly completed.
(b) Each invoice must reference the work order and include the lien waivers required by Section 6.
(c) Contractor will pay undisputed amounts within 7 business days after receiving the corresponding payment from the owner. If the owner has not paid for a reason Subcontractor did not cause, Contractor will pay within 60 days after approving the invoice. Receipt of payment from the owner is not a condition that removes Contractor's duty to pay.
(d) Contractor may withhold amounts reasonably needed to cover defective or incomplete work, third party claims, liens, damage caused by Subcontractor, or missing required documents, and will state the reason in writing.
(e) Retainage is 0% and will never exceed 10%. Any retainage will be held and released as applicable law requires.
(f) Payment is not acceptance of defective work.

## 5. Changes
Contractor may add, remove or revise work. Changes in price or time require a written or electronic change order approved by Contractor before the changed work begins. In an emergency threatening people or property, Subcontractor will act reasonably and give written notice within one business day. Extra work done without approval is not payable.

## 6. Liens and waivers
With each invoice Subcontractor will provide a lien waiver conditioned on payment of that amount, and on request waivers from its own subcontractors and suppliers. After final payment it will provide a final waiver. Nothing in this agreement waives lien rights before payment or any other right that applicable law does not allow to be waived. Provided Contractor has paid what is due, Subcontractor will promptly remove or bond off any lien filed by those it hired or bought from.

## 7. Independent contractor
Subcontractor is an independent business and controls how its work is performed. Its owners and workers are not employees of Contractor. Subcontractor is responsible for its own wages, payroll taxes, benefits, workers' compensation, tools and licenses, and for confirming that its workers are legally authorized to work. It will provide a completed W-9 before first payment.

## 8. Insurance and licenses
Before starting any work, and for as long as it works for Contractor, Subcontractor will keep the following in force with insurers authorized to write them:
• Commercial general liability, including products and completed operations: at least $1,000,000 each occurrence and $2,000,000 aggregate. Completed operations coverage continues for at least 2 years after the work is finished.
• Workers' compensation as required by law, and employer's liability of at least $500,000. An owner relying on an exemption must say so in writing and provide any proof Contractor requests.
• Commercial automobile liability: at least $1,000,000 combined single limit.
• Any added coverage a work order requires.
Contractor will be named as additional insured on the general liability policy, for ongoing and completed operations, for liability caused in whole or in part by the acts or omissions of Subcontractor or those working for it, to the extent applicable law permits. Subcontractor's coverage is primary and noncontributory for that liability. Where applicable law permits, including for work outside Kansas, Subcontractor's insurers will waive subrogation against Contractor. Subcontractor will deliver certificates and endorsements before starting, replace them before they expire, and give prompt notice of cancellation or reduction. Subcontractor will hold every trade license and registration its work requires. Allowing work to start without a document does not waive the requirement.

## 9. Indemnity
To the fullest extent permitted by law, Subcontractor will indemnify, defend and hold harmless Contractor, its members and employees, and the owner from claims, losses and expenses, including reasonable attorney fees, for bodily injury, death, property damage, liens, taxes or violations of law, but only to the extent caused by the negligence, wrongful act, breach or violation of Subcontractor or anyone for whom it is responsible. This section does not require Subcontractor to indemnify anyone for that person's own negligence or wrongdoing. Claims by Subcontractor's own employees are covered to the same extent, and workers' compensation statutes do not limit this obligation as between the parties. Any duty to defend applies only as applicable law allows.

## 10. Safety and jobsite conduct
Subcontractor is responsible for the safety of its workers and will follow OSHA and all other safety laws and site rules. It will report injuries, damage and unsafe conditions to Contractor the same day. It will keep its areas clean, remove its debris, protect finished surfaces and occupants' property, and conduct itself professionally. No one may work while impaired. Contractor may stop unsafe work or require a person to leave the site.

## 11. Warranty and correction
Subcontractor warrants that its work and materials are new unless stated otherwise, free from defects, and in conformity with the work order, for one year after final completion of the project, or longer where a manufacturer or the project contract provides and Subcontractor has been told. Subcontractor will correct nonconforming work and resulting damage at its cost, starting within 5 business days after notice, or sooner in an emergency. If it does not, Contractor may have the work corrected and recover the reasonable cost. This warranty does not shorten any legal limitation period.

## 12. Subcontracting
Subcontractor will not assign this agreement or subcontract any work without Contractor's written approval. Approved lower tier subcontractors must meet Sections 6 through 10, and Subcontractor remains responsible for their work and payment.

## 13. Default and termination
If Subcontractor fails to perform, Contractor may give written notice. If the failure is not corrected within 3 business days, Contractor may supplement the work, withhold payment for the resulting cost, or terminate the work order or this agreement. Contractor may act immediately for a serious safety violation, abandonment, lapsed insurance or license, dishonesty or insolvency. Contractor may also end a work order for its own convenience, and will then pay for work properly performed and materials that cannot be returned, but not lost profit on work not performed. Either party may end this agreement on written notice, without affecting open work orders unless they are also terminated. If Contractor fails to pay an undisputed amount when due, Subcontractor may suspend work after 7 days' written notice and use any remedy the law provides.

## 14. Customers, confidentiality and photos
For 12 months after its last work on a project, Subcontractor will not solicit or accept work directly from that project's customer for that property without Contractor's written consent. It will keep Contractor's pricing, customer information and documents confidential. Jobsite photos may be taken for project records; public or marketing use by Subcontractor requires Contractor's consent.

## 15. Disputes and governing law
The parties will first negotiate in good faith, then attempt mediation. An unresolved dispute may be brought in the courts of Jackson County, Missouri. Missouri law governs, except that for a project in another state, that state's law applies where it requires, and disputes will be heard there if its law requires. Mediation does not delay any lien or bond deadline. Subcontractor will continue undisputed work while a dispute is pending, as long as undisputed amounts are being paid.

## 16. General terms
This agreement and accepted work orders are the entire agreement on their subject. Amendments must be in writing and accepted by both parties. A failure to enforce a term is not a waiver. If a term is unenforceable, it is narrowed as little as needed and the rest remains. Sections that by their nature should survive termination do so. Notices may be given by email to the addresses in this agreement or through Contractor's subcontractor portal. Electronic signatures and records have the same effect as paper originals. The person signing confirms authority to bind the business.$agreement$
  where id = 1 and sub_agreement_text is null;
update app_settings set compliance_enforcement = 'block' where id = 1;

-- A changed agreement is a new version; earlier signatures stay on file.
create or replace function trg_sub_agreement_version()
returns trigger language plpgsql set search_path = public as $$
begin
  if NEW.sub_agreement_text is distinct from OLD.sub_agreement_text then
    NEW.sub_agreement_version := OLD.sub_agreement_version + 1;
  else
    NEW.sub_agreement_version := OLD.sub_agreement_version;
  end if;
  return NEW;
end; $$;
drop trigger if exists trg_sub_agreement_version on app_settings;
create trigger trg_sub_agreement_version before update on app_settings
  for each row execute function trg_sub_agreement_version();

create table if not exists sub_agreement_signatures (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  version integer not null,
  agreement_text text not null,
  signer_name text not null,
  signer_title text not null,
  signature_image text not null,
  consent_version text,
  signed_by_email text,
  user_agent text,
  signed_at timestamptz not null default now(),
  countersign_name text,
  countersign_title text,
  countersign_image text,
  countersigned_by_email text,
  countersigned_at timestamptz,
  unique (company_id, version)
);
alter table sub_agreement_signatures enable row level security;
drop policy if exists "Admin can read sub agreements" on sub_agreement_signatures;
create policy "Admin can read sub agreements" on sub_agreement_signatures for select using (is_admin());
drop policy if exists "Sub admin can read own agreement" on sub_agreement_signatures;
create policy "Sub admin can read own agreement" on sub_agreement_signatures for select using (
  exists (select 1 from sub_portal_users u where u.company_id = sub_agreement_signatures.company_id
          and u.role = 'admin' and lower(trim(u.email)) = lower(trim(auth.jwt() ->> 'email'))));

create table if not exists sub_onboarding (
  company_id uuid primary key references companies(id) on delete cascade,
  started_at timestamptz not null default now(),
  reminder_stage integer not null default 0,
  last_reminder_at timestamptz,
  stalled_at timestamptz,
  completed_at timestamptz,
  upload_token uuid not null unique default gen_random_uuid(),
  token_expires_at timestamptz not null default now() + interval '90 days'
);
alter table sub_onboarding enable row level security;
drop policy if exists "Admin can do everything on sub_onboarding" on sub_onboarding;
create policy "Admin can do everything on sub_onboarding" on sub_onboarding for all using (is_admin()) with check (is_admin());

create or replace function _is_sub_admin(target_company_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from sub_portal_users where company_id = target_company_id and role = 'admin'
                 and lower(trim(email)) = lower(trim(auth.jwt() ->> 'email')));
$$;

create or replace function _compliance_doc_label(t text)
returns text language sql immutable as $$
  select case t when 'w9' then 'W-9' when 'coi_gl' then 'General Liability certificate'
    when 'coi_wc' then 'Workers'' Comp certificate' when 'coi_auto' then 'Auto certificate'
    when 'license' then 'license' when 'agreement' then 'subcontractor agreement' else 'document' end;
$$;

create or replace function sub_compliance_summary(target_company_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s app_settings%rowtype;
  c companies%rowtype;
  req text[];
  t text;
  best sub_compliance_docs%rowtype;
  pending_id uuid;
  rejected_id uuid;
  st text;
  items jsonb := '[]'::jsonb;
  overall text := 'compliant';
  days_left integer;
begin
  if not (is_admin() or is_sub_portal_member(target_company_id) or _is_trusted_context()) then
    raise exception 'Not authorized';
  end if;

  select * into s from app_settings where id = 1;
  select * into c from companies where id = target_company_id;
  if c.id is null then
    return null;
  end if;
  if c.compliance_exempt then
    return jsonb_build_object('overall', 'exempt', 'required', '[]'::jsonb);
  end if;

  req := coalesce(c.compliance_required_override, s.compliance_required_types, array['w9', 'coi_gl']);
  -- Extras asked of this company on top of the list (agreement, license).
  select req || coalesce(array_agg(x), '{}') into req
  from unnest(coalesce(c.compliance_extra_types, '{}')) x where not (x = any (req));

  foreach t in array req loop
    if t = 'agreement' then
      continue when nullif(btrim(coalesce(s.sub_agreement_text, '')), '') is null;
      st := case when exists (select 1 from sub_agreement_signatures g
        where g.company_id = target_company_id and g.version = s.sub_agreement_version) then 'ok' else 'missing' end;
      if st = 'missing' then overall := 'noncompliant'; end if;
      items := items || jsonb_build_array(jsonb_build_object('doc_type', t, 'status', st, 'renewal_pending', false));
      continue;
    end if;
    -- A document with no expiry (a W-9) never expires; otherwise prefer the
    -- one that's still valid, then the latest-expiring.
    select * into best
    from sub_compliance_docs d
    where d.company_id = target_company_id and d.doc_type = t and d.status = 'approved'
    order by (coalesce(d.expires_at, 'infinity'::date) < current_date), coalesce(d.expires_at, 'infinity'::date) desc
    limit 1;

    select d.id into pending_id from sub_compliance_docs d
      where d.company_id = target_company_id and d.doc_type = t and d.status = 'pending_review'
      order by d.created_at desc limit 1;
    select d.id into rejected_id from sub_compliance_docs d
      where d.company_id = target_company_id and d.doc_type = t and d.status = 'rejected'
      order by d.created_at desc limit 1;

    days_left := null;
    if best.id is not null then
      if best.expires_at is not null then
        days_left := best.expires_at - current_date;
      end if;
      if best.expires_at is not null and best.expires_at < current_date then
        st := 'expired';
      elsif t = 'coi_gl' and s.compliance_min_gl_amount is not null and coalesce(best.coverage_amount, 0) < s.compliance_min_gl_amount then
        st := 'insufficient';
      elsif best.expires_at is not null and best.expires_at <= current_date + s.compliance_expiring_days then
        st := 'expiring';
      else
        st := 'ok';
      end if;
    elsif pending_id is not null then
      st := 'pending';
    elsif rejected_id is not null then
      st := 'rejected';
    else
      st := 'missing';
    end if;

    if st in ('missing', 'expired', 'rejected', 'insufficient', 'pending') then
      overall := 'noncompliant';
    elsif st = 'expiring' and overall = 'compliant' then
      overall := 'expiring';
    end if;

    items := items || jsonb_build_array(jsonb_build_object(
      'doc_type', t,
      'status', st,
      'doc_id', best.id,
      'expires_at', best.expires_at,
      'days_left', days_left,
      'carrier', best.carrier,
      'coverage_amount', best.coverage_amount,
      'pending_doc_id', pending_id,
      'renewal_pending', (best.id is not null and pending_id is not null)
    ));
    best := null;
  end loop;

  return jsonb_build_object('overall', overall, 'required', items);
end;
$$;


create or replace function run_compliance_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  s app_settings%rowtype;
  d record;
  sent integer := 0;
  stage integer;
  label text;
  sub_msg text;
  when_text text;
begin
  if not _is_trusted_context() then
    raise exception 'Not authorized';
  end if;
  select * into s from app_settings where id = 1;

  for d in
    select dd.id, dd.company_id, dd.doc_type, dd.expires_at, dd.last_reminder_stage, c.company_name,
           c.compliance_exempt, coalesce(c.compliance_required_override, s.compliance_required_types) || c.compliance_extra_types as req
    from sub_compliance_docs dd
    join companies c on c.id = dd.company_id
    where dd.status = 'approved' and dd.expires_at is not null
  loop
    continue when d.compliance_exempt or not (d.doc_type = any (d.req));

    stage := case
      when d.expires_at < current_date then 3
      when d.expires_at <= current_date + 7 then 2
      when d.expires_at <= current_date + s.compliance_expiring_days then 1
      else 0 end;
    continue when stage = 0 or stage <= d.last_reminder_stage;

    label := case d.doc_type when 'w9' then 'W-9' when 'coi_gl' then 'General Liability certificate'
      when 'coi_wc' then 'Workers'' Comp certificate' when 'coi_auto' then 'Auto certificate'
      when 'license' then 'license' else 'document' end;
    when_text := to_char(d.expires_at, 'Mon DD, YYYY');

    if stage = 3 then
      sub_msg := 'Your ' || label || ' expired on ' || when_text || '. Please upload a current one so we can keep scheduling and paying you.';
    else
      sub_msg := 'Your ' || label || ' expires on ' || when_text || '. Please upload the renewed copy.';
    end if;

    insert into portal_notifications (recipient_kind, company_id, category, message, link_path, source_id)
    values ('subcontractor', d.company_id, case when stage = 3 then 'compliance_expired' else 'compliance_expiring' end,
            sub_msg, '/sub-portal/settings', d.id);

    insert into notifications (message)
    values (d.company_name || ': ' || label || case when stage = 3 then ' expired ' else ' expires ' end || when_text || '.');

    update sub_compliance_docs set last_reminder_stage = stage where id = d.id;
    sent := sent + 1;
  end loop;

  return sent;
end;
$$;


create or replace function trg_work_orders_compliance_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  mode text;
  summary jsonb;
  gaps text;
  fresh_override boolean;
begin
  if NEW.status not in ('issued', 'paid') or NEW.status is not distinct from OLD.status or NEW.company_id is null then
    return NEW;
  end if;

  select compliance_enforcement into mode from app_settings where id = 1;
  if coalesce(mode, 'warn') <> 'block' then
    return NEW;
  end if;

  summary := sub_compliance_summary(NEW.company_id);
  if summary is null or summary ->> 'overall' <> 'noncompliant' then
    return NEW;
  end if;

  -- An override counts only if it was supplied in THIS update (a stale one
  -- from an earlier transition doesn't carry over), by staff, with a reason.
  fresh_override := (is_admin() or _is_trusted_context())
    and NEW.compliance_override_at is distinct from OLD.compliance_override_at
    and nullif(btrim(coalesce(NEW.compliance_override_reason, '')), '') is not null;

  if fresh_override then
    NEW.compliance_override_by := coalesce(auth.jwt() ->> 'email', 'system');
    insert into notifications (message, job_id)
    values ('Compliance override on a work order (' || NEW.status || '): ' || btrim(NEW.compliance_override_reason), NEW.job_id);
    return NEW;
  end if;

  select string_agg(
    (case r ->> 'doc_type' when 'w9' then 'W-9' when 'coi_gl' then 'General Liability' when 'coi_wc' then 'Workers'' Comp'
      when 'coi_auto' then 'Auto' when 'license' then 'License' when 'agreement' then 'Subcontractor agreement' else 'Document' end) || ' (' || (r ->> 'status') || ')', ', ')
  into gaps
  from jsonb_array_elements(summary -> 'required') r
  where r ->> 'status' in ('missing', 'expired', 'rejected', 'insufficient', 'pending');

  raise exception 'COMPLIANCE_BLOCK: this subcontractor is not compliant: %', coalesce(gaps, 'documents outstanding');
end;
$$;


-- Clears a new sub once nothing is outstanding.
create or replace function _check_sub_onboarding(target_company_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  o sub_onboarding%rowtype;
  summary jsonb;
  name_text text;
begin
  select * into o from sub_onboarding where company_id = target_company_id for update;
  if o.company_id is null or o.completed_at is not null then return; end if;
  summary := sub_compliance_summary(target_company_id);
  if summary is null or summary ->> 'overall' = 'noncompliant' then return; end if;
  update sub_onboarding set completed_at = now(), stalled_at = null where company_id = target_company_id;
  select company_name into name_text from companies where id = target_company_id;
  insert into notifications (message, source_id)
  values (coalesce(name_text, 'A subcontractor') || ' has all documents on file and is cleared for work.', target_company_id);
  insert into portal_notifications (recipient_kind, company_id, category, message, link_path)
  values ('subcontractor', target_company_id, 'compliance_reviewed', 'All of your documents are on file. You are cleared for work.', '/sub-portal/settings');
end; $$;

create or replace function trg_sub_onboarding_doc()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if NEW.status = 'approved' then perform _check_sub_onboarding(NEW.company_id); end if;
  return NEW;
end; $$;
-- Named to run after the trigger that retires the older certificate.
drop trigger if exists trg_zz_sub_onboarding_doc on sub_compliance_docs;
create trigger trg_zz_sub_onboarding_doc after insert or update of status on sub_compliance_docs
  for each row execute function trg_sub_onboarding_doc();

create or replace function start_sub_onboarding(
  target_company_id uuid, needs_license boolean default true,
  agent_name_in text default null, agent_email_in text default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c companies%rowtype;
  clean_email text;
  extras text[];
  token uuid := gen_random_uuid();
begin
  if not is_admin() then raise exception 'Not authorized'; end if;
  select * into c from companies where id = target_company_id for update;
  if c.id is null then raise exception 'Company not found'; end if;
  clean_email := lower(trim(coalesce(c.contact_email, '')));
  if clean_email = '' then raise exception 'Add a contact email for this subcontractor first'; end if;

  extras := array_remove(array_remove(coalesce(c.compliance_extra_types, '{}'), 'agreement'), 'license') || array['agreement'];
  if coalesce(needs_license, true) then extras := extras || array['license']; end if;

  update companies set compliance_extra_types = extras,
    agent_name = coalesce(nullif(btrim(agent_name_in), ''), agent_name),
    agent_email = coalesce(lower(nullif(btrim(agent_email_in), '')), agent_email),
    portal_invited_at = now()
  where id = target_company_id;

  insert into sub_portal_users (company_id, email, role, invited_at)
  values (target_company_id, clean_email, 'admin', now())
  on conflict (company_id, email) do update set role = 'admin', invited_at = now();

  insert into sub_onboarding (company_id, upload_token) values (target_company_id, token)
  on conflict (company_id) do update set started_at = now(), reminder_stage = 0, last_reminder_at = null,
    stalled_at = null, completed_at = null, upload_token = excluded.upload_token,
    token_expires_at = now() + interval '90 days';

  select * into c from companies where id = target_company_id;
  return jsonb_build_object('token', token, 'email', clean_email, 'company_name', c.company_name,
    'contact_name', c.contact_name, 'agent_name', c.agent_name, 'agent_email', c.agent_email,
    'summary', sub_compliance_summary(target_company_id));
end; $$;

create or replace function sub_agreement_current(target_company_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  s app_settings%rowtype;
  sig sub_agreement_signatures%rowtype;
begin
  if not (is_admin() or _is_sub_admin(target_company_id)) then raise exception 'Not authorized'; end if;
  select * into s from app_settings where id = 1;
  select * into sig from sub_agreement_signatures where company_id = target_company_id order by version desc limit 1;
  return jsonb_build_object('version', s.sub_agreement_version, 'text', s.sub_agreement_text,
    'signature', case when sig.id is null then null else to_jsonb(sig) end);
end; $$;

create or replace function sign_sub_agreement(
  target_company_id uuid, version_in integer, signer_name_in text, signer_title_in text,
  signature_in text, consent_version_in text, stroke_length_in integer, user_agent_in text default null
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  s app_settings%rowtype;
  new_id uuid;
  name_text text;
begin
  if not _is_sub_admin(target_company_id) then raise exception 'Only a company admin can sign the agreement'; end if;
  select * into s from app_settings where id = 1;
  if nullif(btrim(coalesce(s.sub_agreement_text, '')), '') is null then raise exception 'There is no agreement to sign yet'; end if;
  if version_in is distinct from s.sub_agreement_version then raise exception 'The agreement changed. Reload the page and read the new version.'; end if;
  if nullif(btrim(coalesce(signer_name_in, '')), '') is null or nullif(btrim(coalesce(signer_title_in, '')), '') is null then
    raise exception 'Printed name and title are required';
  end if;
  if signature_in is null or signature_in not like 'data:image/png;base64,%' or length(signature_in) > 600000 or coalesce(stroke_length_in, 0) < 80 then
    raise exception 'Please sign in the signature box';
  end if;
  if nullif(btrim(coalesce(consent_version_in, '')), '') is null then raise exception 'Consent to sign electronically is required'; end if;
  if exists (select 1 from sub_agreement_signatures where company_id = target_company_id and version = s.sub_agreement_version) then
    raise exception 'This agreement has already been signed';
  end if;

  insert into sub_agreement_signatures (company_id, version, agreement_text, signer_name, signer_title, signature_image, consent_version, signed_by_email, user_agent)
  values (target_company_id, s.sub_agreement_version, s.sub_agreement_text, left(btrim(signer_name_in), 200), left(btrim(signer_title_in), 100),
    signature_in, left(consent_version_in, 20), auth.jwt() ->> 'email', left(user_agent_in, 400))
  returning id into new_id;

  select company_name into name_text from companies where id = target_company_id;
  insert into notifications (message, source_id) values (coalesce(name_text, 'A subcontractor') || ' signed the subcontractor agreement.', target_company_id);
  perform _check_sub_onboarding(target_company_id);
  return new_id;
end; $$;

create or replace function countersign_sub_agreement(signature_id uuid, name_in text, title_in text, image_in text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Not authorized'; end if;
  if nullif(btrim(coalesce(name_in, '')), '') is null or image_in is null or image_in not like 'data:image/png;base64,%' or length(image_in) > 600000 then
    raise exception 'Printed name and signature are required';
  end if;
  update sub_agreement_signatures set countersign_name = left(btrim(name_in), 200), countersign_title = left(btrim(title_in), 100),
    countersign_image = image_in, countersigned_by_email = auth.jwt() ->> 'email', countersigned_at = now()
  where id = signature_id and countersigned_at is null;
  if not found then raise exception 'This agreement was already countersigned'; end if;
end; $$;

create or replace function waive_sub_license(target_company_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare name_text text;
begin
  if not (is_admin() or _is_sub_admin(target_company_id)) then raise exception 'Not authorized'; end if;
  update companies set compliance_extra_types = array_remove(compliance_extra_types, 'license')
  where id = target_company_id and 'license' = any (compliance_extra_types)
  returning company_name into name_text;
  if not found then return; end if;
  if not is_admin() then
    insert into notifications (message, source_id) values (coalesce(name_text, 'A subcontractor') || ' says they do not hold a trade license.', target_company_id);
  end if;
  perform _check_sub_onboarding(target_company_id);
end; $$;

-- The insurance agent has no login. These run only from the server.
create or replace function agent_doc_request(token_in uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o sub_onboarding%rowtype;
  c companies%rowtype;
  summary jsonb;
begin
  if not _is_trusted_context() then raise exception 'Not authorized'; end if;
  select * into o from sub_onboarding where upload_token = token_in;
  if o.company_id is null or o.token_expires_at < now() then return null; end if;
  select * into c from companies where id = o.company_id;
  summary := sub_compliance_summary(o.company_id);
  return jsonb_build_object('company_id', c.id, 'company_name', c.company_name,
    'items', coalesce((select jsonb_agg(jsonb_build_object('doc_type', r ->> 'doc_type', 'status', r ->> 'status'))
      from jsonb_array_elements(summary -> 'required') r where r ->> 'doc_type' in ('coi_gl', 'coi_wc', 'coi_auto')), '[]'::jsonb));
end; $$;

create or replace function submit_agent_compliance_doc(
  token_in uuid, doc_type_in text, storage_path_in text, file_name_in text,
  expires_at_in date, carrier_in text default null, policy_number_in text default null
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  o sub_onboarding%rowtype;
  c companies%rowtype;
  new_id uuid;
begin
  if not _is_trusted_context() then raise exception 'Not authorized'; end if;
  select * into o from sub_onboarding where upload_token = token_in for update;
  if o.company_id is null or o.token_expires_at < now() then raise exception 'This link has expired'; end if;
  if doc_type_in not in ('coi_gl', 'coi_wc', 'coi_auto') then raise exception 'Only insurance certificates can be sent here'; end if;
  if expires_at_in is null or expires_at_in < current_date then raise exception 'Enter an expiration date that has not passed'; end if;
  if storage_path_in is null or storage_path_in not like ('compliance/' || o.company_id::text || '/%') or storage_path_in like '%..%' then
    raise exception 'Invalid file';
  end if;
  if (select count(*) from sub_compliance_docs where company_id = o.company_id and status = 'pending_review') >= 12 then
    raise exception 'Several documents are already waiting for review';
  end if;
  select * into c from companies where id = o.company_id;
  insert into sub_compliance_docs (company_id, doc_type, storage_path, file_name, expires_at, carrier, policy_number, status, uploaded_by_kind, uploaded_by_email, notes)
  values (o.company_id, doc_type_in, storage_path_in, left(file_name_in, 300), expires_at_in, left(carrier_in, 200), left(policy_number_in, 100),
    'pending_review', 'sub', c.agent_email, 'Sent by the insurance agent')
  returning id into new_id;
  insert into notifications (message, source_id)
  values (c.company_name || ' uploaded ' || case when doc_type_in = 'coi_auto' then 'an ' else 'a ' end || _compliance_doc_label(doc_type_in) || ' for review (sent by their insurance agent).', c.id);
  return new_id;
end; $$;

revoke all on function _check_sub_onboarding(uuid) from public, anon, authenticated;
revoke all on function _is_sub_admin(uuid) from public, anon;
grant execute on function _is_sub_admin(uuid) to authenticated;
revoke all on function start_sub_onboarding(uuid, boolean, text, text) from public, anon;
revoke all on function sub_agreement_current(uuid) from public, anon;
revoke all on function sign_sub_agreement(uuid, integer, text, text, text, text, integer, text) from public, anon;
revoke all on function countersign_sub_agreement(uuid, text, text, text) from public, anon;
revoke all on function waive_sub_license(uuid) from public, anon;
grant execute on function start_sub_onboarding(uuid, boolean, text, text) to authenticated;
grant execute on function sub_agreement_current(uuid) to authenticated;
grant execute on function sign_sub_agreement(uuid, integer, text, text, text, text, integer, text) to authenticated;
grant execute on function countersign_sub_agreement(uuid, text, text, text) to authenticated;
grant execute on function waive_sub_license(uuid) to authenticated;
revoke all on function agent_doc_request(uuid) from public, anon, authenticated;
revoke all on function submit_agent_compliance_doc(uuid, text, text, text, date, text, text) from public, anon, authenticated;
grant execute on function agent_doc_request(uuid) to service_role;
grant execute on function submit_agent_compliance_doc(uuid, text, text, text, date, text, text) to service_role;
revoke all on function sub_compliance_summary(uuid) from public, anon;
grant execute on function sub_compliance_summary(uuid) to authenticated, service_role;
revoke all on function run_compliance_reminders() from public, anon, authenticated;
grant execute on function run_compliance_reminders() to service_role;
