-- ============================================================================
-- Phase 11 — scheduled-job runner: one live run per job type (01_SYSTEM_ARCHITECTURE.md §7).
--
-- §7 requires every job to be "safe to run twice for the same period without duplicate side effects".
-- The runner (src/server/jobs/runner.ts) is triggered by a Cron Trigger every 15 minutes AND can be
-- invoked by hand (POST /api/cron/:job). Before this migration nothing stopped two invocations of the
-- same job from overlapping: a manual run during a scheduled run, or a slow run still going when the
-- next tick arrives, both executed concurrently.
--
-- fn_acquire_job_lease() is the atomic guard:
--   * a run that has been "running" longer than p_lease_minutes is presumed dead (Worker evicted,
--     process killed mid-run) and is closed out as failed, so a crash can never wedge a job forever;
--   * the partial unique index allows at most ONE 'running' row per job type, so exactly one of two
--     racing callers gets a run id and the other gets NULL ("someone else holds the lease").
--
-- Additive only (a new index + a new function): safe to apply before the matching application code
-- is deployed, and an application rollback does not need this to be undone (blueprint §11 Rollback).
-- EXECUTE is service_role only, same as every other definer function (see 0038).
-- ============================================================================

create unique index if not exists job_runs_one_running_per_type
  on job_runs (job_type) where status = 'running';

create index if not exists job_runs_type_started_idx
  on job_runs (job_type, started_at desc);

create or replace function fn_acquire_job_lease(p_job_type text, p_lease_minutes integer)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_run_id uuid;
begin
  if p_job_type is null or length(btrim(p_job_type)) = 0 then
    raise exception 'job type is required' using errcode = '22023';
  end if;
  if p_lease_minutes is null or p_lease_minutes < 1 then
    raise exception 'lease must be at least 1 minute' using errcode = '22023';
  end if;

  update job_runs
     set status = 'failed',
         finished_at = now(),
         error = 'lease expired: run did not finish within ' || p_lease_minutes || ' minutes'
   where job_type = p_job_type
     and status = 'running'
     and started_at < now() - make_interval(mins => p_lease_minutes);

  insert into job_runs (job_type, status) values (p_job_type, 'running')
  returning id into v_run_id;
  return v_run_id;
exception
  when unique_violation then
    return null;  -- another live run holds the lease
end;
$$;

revoke execute on function fn_acquire_job_lease(text, integer) from public, anon, authenticated;
grant execute on function fn_acquire_job_lease(text, integer) to service_role;
