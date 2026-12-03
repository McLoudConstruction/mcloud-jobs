-- Removes voice notes. Recorded files stay in the voice-notes bucket; delete
-- them and the bucket from the Storage page if they are no longer wanted.
begin;
drop policy if exists "Staff manage voice note files" on storage.objects;
drop table if exists job_voice_notes;
commit;
