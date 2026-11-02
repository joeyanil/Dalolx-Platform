import type { SupabaseClient } from "@supabase/supabase-js";
import type { SystemAlert } from "./system-alerts";

export interface JobOutcome {
  /** Returned to the caller of the cron route; never persisted verbatim (job_runs stores status/error only). */
  result: Record<string, unknown>;
  /** Critical notifications to raise AFTER the run is recorded as succeeded (e.g. genuine drift found). */
  alerts?: SystemAlert[];
}

export interface JobDefinition {
  /** job_runs.job_type and the `:job` segment of POST /api/cron/:job. */
  type: string;
  /** Minimum minutes between the START of two successful runs. The dispatcher ticks every 15 minutes. */
  intervalMinutes: number;
  /** A run still 'running' after this long is presumed dead and is closed out as failed (fn_acquire_job_lease). */
  leaseMinutes: number;
  /** Consecutive failed runs before a Critical `system.job_failed` alert is raised (once per streak). */
  failureAlertThreshold: number;
  run(admin: SupabaseClient): Promise<JobOutcome>;
}

export type JobRunStatus = "succeeded" | "failed" | "skipped_locked";

export interface JobRunReport {
  job: string;
  status: JobRunStatus;
  jobRunId?: string;
  error?: string;
  result?: Record<string, unknown>;
}
