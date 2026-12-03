-- Rollback for Migration 225. This reopens the hole described there, so use it
-- only if something that must write through one of these views turns up.
grant insert, update, delete on
  public.customer_visible_job_photos,
  public.customer_visible_work_order_progress
to authenticated;
