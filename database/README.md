# Database

| Folder | What is in it |
|---|---|
| `migrations/` | `supabase-migration-NNN-description.sql`, run in number order in the Supabase SQL editor. Next number: 226. |
| `rollbacks/` | `rollback-NNN...sql`, undoes the migration with the same number. |
| `diagnostics/` | Read only checks to run by hand when something looks wrong. |
| `schema.sql` | The original starting schema, before migration 002. It is not the current schema. |

## Rules

- Never put a password, key or secret in a migration. This repository is public. Secrets go in `app_private_secrets`, typed straight into the SQL editor.
- A new view gets write access for the public roles by default. Revoke it in the same migration:
  `revoke insert, update, delete, truncate on public.my_view from anon, authenticated;`
- A migration that has already run is not renamed or renumbered.

## Known gaps in the numbering

067, 068, 071, 074 and 089 are not in the repository (071 was applied straight in the SQL editor). 081, 140 and 141 are each used more than once.
