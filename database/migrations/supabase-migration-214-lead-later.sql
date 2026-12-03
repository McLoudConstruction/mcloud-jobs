-- 214: a new inquiry can be put off and brought back on a chosen day.
-- Jobs already do this through job_snoozes (migration 198). Safe to run twice.
alter table opportunities add column if not exists snoozed_until date;
