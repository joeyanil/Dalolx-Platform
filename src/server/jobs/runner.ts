import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { raiseJobAlert } from "./system-alerts";
import type { JobDefinition, JobRunReport } from "./types";

/** Cron fires on a 15-minute grid with a few seconds of jitter; without slack a 15-minute job would
 *  silently run every 30 minutes because the previous run "started" a few seconds after the tick. */
const DUE_SLACK_MS = 2 * 60 * 1000;
const MAX_ERROR_LENGTH = 500;

/**
 * Execute one job under the lease. Never throws: a job failure is recorded and reported, because the
 * dispatcher must keep going to the next job and 01 §7 forbids failing silently.
 */
export async function runJob(admin: SupabaseClient, def: JobDefinition): Promise<JobRunReport> {
  const { data: runId, error: leaseError } = await admin.rpc("fn_acquire_job_lease", {
    p_job_type: def.type,
    p_lease_minutes: def.leaseMinutes,
  });
  if (leaseError) {
    // Could not even record a start. Surface it as a failure of this attempt (no job_runs row exists to alert on).
    console.error(`job ${def.type}: unable to acquire lease`, leaseError);
    return { job: def.type, status: "failed", error: "unable to record job start" };
  }
  if (!runId) return { job: def.type, status: "skipped_locked" };
  const jobRunId = runId as string;

  try {
    const outcome = await def.run(admin);
    const { error: finishError } = await admin
      .from("job_runs")
      .update({ status: "succeeded", finished_at: new Date().toISOString() })
      .eq("id", jobRunId);
    if (finishError) console.error(`job ${def.type}: finished but could not record success`, finishError);
    for (const alert of outcome.alerts ?? []) await raiseJobAlert(admin, jobRunId, alert);
    return { job: def.type, status: "succeeded", jobRunId, result: outcome.result };
  } catch (err) {
    const message = (err instanceof Error ? err.message : "unknown error").slice(0, MAX_ERROR_LENGTH);
    const { error: finishError } = await admin
      .from("job_runs")
      .update({ status: "failed", finished_at: new Date().toISOString(), error: message })
      .eq("id", jobRunId);
    if (finishError) console.error(`job ${def.type}: failed and could not record the failure`, finishError);
    await alertOnFailureStreak(admin, def, jobRunId);
    return { job: def.type, status: "failed", jobRunId, error: message };
  }
}

/**
 * 01 §7: "if retries exhaust, raise a Critical internal notification — never fail silently". The
 * dispatcher retries a failed job on its next tick (a job with no success is always due); this alerts when
 * the failure STREAK first reaches the threshold, once, not on every tick of a long outage.
 */
async function alertOnFailureStreak(admin: SupabaseClient, def: JobDefinition, jobRunId: string): Promise<void> {
  const { data, error } = await admin
    .from("job_runs")
    .select("status")
    .eq("job_type", def.type)
    .order("started_at", { ascending: false })
    .limit(def.failureAlertThreshold + 1);
  if (error || !data) {
    console.error(`job ${def.type}: could not read run history for the failure-streak alert`, error);
    return;
  }
  const statuses = data.map((r: { status: string }) => r.status);
  let streak = 0;
  while (streak < statuses.length && statuses[streak] === "failed") streak++;
  if (streak !== def.failureAlertThreshold) return;
  await raiseJobAlert(admin, jobRunId, {
    eventType: "system.job_failed",
    title: `Scheduled job failing: ${def.type} (${streak} runs in a row)`,
    body: `The ${def.type} job has failed ${streak} consecutive runs. See job_runs for the error.`,
  });
}

async function isDue(admin: SupabaseClient, def: JobDefinition, now: Date): Promise<boolean> {
  const { data, error } = await admin
    .from("job_runs")
    .select("started_at")
    .eq("job_type", def.type)
    .eq("status", "succeeded")
    .order("started_at", { ascending: false })
    .limit(1);
  // If history cannot be read, run: a redundant run is safe (idempotent jobs + the lease); a skipped run is silent.
  if (error) {
    console.error(`job ${def.type}: could not read last success; running anyway`, error);
    return true;
  }
  const last = data?.[0]?.started_at as string | undefined;
  if (!last) return true;
  return now.getTime() - new Date(last).getTime() >= def.intervalMinutes * 60_000 - DUE_SLACK_MS;
}

/** One dispatcher tick: run every job that is due, one at a time, isolating failures. */
export async function runDueJobs(
  admin: SupabaseClient,
  definitions: readonly JobDefinition[],
  now: Date = new Date(),
): Promise<JobRunReport[]> {
  const reports: JobRunReport[] = [];
  for (const def of definitions) {
    if (!(await isDue(admin, def, now))) continue;
    reports.push(await runJob(admin, def));
  }
  return reports;
}
