-- 221: voice notes recorded from the + button. Staff only. Safe to run more
-- than once. Rollback: rollback/supabase-migration-221-rollback.sql
begin;

create table if not exists job_voice_notes (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  storage_path text not null,
  duration_seconds int,
  transcript text,
  created_by_email text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
create index if not exists job_voice_notes_job_idx on job_voice_notes (job_id, created_at desc);
alter table job_voice_notes enable row level security;
drop policy if exists "Admin full access to job_voice_notes" on job_voice_notes;
create policy "Admin full access to job_voice_notes" on job_voice_notes for all using (is_admin()) with check (is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice-notes', 'voice-notes', false, 26214400, array['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav'])
on conflict (id) do nothing;

drop policy if exists "Staff manage voice note files" on storage.objects;
create policy "Staff manage voice note files" on storage.objects for all
  using (bucket_id = 'voice-notes' and is_admin()) with check (bucket_id = 'voice-notes' and is_admin());

commit;
