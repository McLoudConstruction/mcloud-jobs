-- Run in Supabase SQL Editor after migration 185. Safe to re-run.
--
-- A staff only library of reusable sentences. Tokens filled in when used:
-- {client_first_name} {project_title} {address}
-- Rollback: database/rollbacks/rollback-186-estimate-snippets.sql

create table if not exists estimate_snippets (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  category text not null default 'recommendation' check (category in ('recommendation', 'greeting', 'note')),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table estimate_snippets enable row level security;
drop policy if exists "Admin full access to estimate_snippets" on estimate_snippets;
create policy "Admin full access to estimate_snippets" on estimate_snippets for all
  using (is_admin()) with check (is_admin());

insert into estimate_snippets (title, body, category, sort_order)
select * from (values
  ('Aging in place', '{client_first_name}, we recommend this Choice because it makes the space safer and easier to use now and for years to come.', 'recommendation', 0),
  ('Best long term value', '{client_first_name}, we recommend this Choice because it solves the problem fully and avoids paying to reopen the same area later.', 'recommendation', 1),
  ('Balanced', '{client_first_name}, we recommend this Choice as the best balance of cost, durability and finished look for {project_title}.', 'recommendation', 2),
  ('Thank you', 'Thank you for having us out, {client_first_name}. Here is what we propose for {address}.', 'greeting', 3)
) as seed(title, body, category, sort_order)
where not exists (select 1 from estimate_snippets);
