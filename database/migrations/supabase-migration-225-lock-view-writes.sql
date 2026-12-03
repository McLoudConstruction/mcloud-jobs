-- Migration 225: portal views are read only.
--
-- Several views run with their owner's rights (they skip row level security on
-- purpose, and filter rows themselves). Supabase grants insert, update and
-- delete on new views to the anon and authenticated roles by default, and the
-- simple ones are updatable. That let anyone holding the public anon key insert
-- rows into work_orders and job_photos through the view, and let a portal
-- customer change or delete rows on their own project.
--
-- The app only ever reads these views. Safe to run more than once.

begin;

revoke insert, update, delete, truncate, references, trigger on
  public.customer_visible_job_photos,
  public.customer_visible_work_order_photos,
  public.customer_visible_work_order_progress,
  public.sub_visible_phases,
  public.sub_visible_jobs,
  public.sub_visible_rfps,
  public.sub_work_orders,
  public.sub_rfp_stats,
  public.prospect_activity
from public, anon, authenticated;

commit;
