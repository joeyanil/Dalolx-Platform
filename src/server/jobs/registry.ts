import "server-only";
import { runOrphanReconciliation } from "./orphan-reconciliation";
import { runOnHoldReminders } from "./on-hold-reminders";
import { runEmailRetry } from "./email-retry";
import { runMilestoneReminders } from "./milestone-reminders";
import { runAuditRetention } from "./audit-retention";
import type { JobDefinition } from "./types";

/**
 * Every recurring job, in one place (01_SYSTEM_ARCHITECTURE.md §7: one job-runner abstraction, not ad hoc
 * cron entries). Adding a job = adding an entry here; the single Cron Trigger (wrangler.jsonc) and the
 * dispatcher pick it up with no further wiring.
 *
 * Every `run` must be idempotent: the lease prevents two runs overlapping, but a retry after a failure
 * re-executes the whole job.
 */
export const JOB_DEFINITIONS: readonly JobDefinition[] = [
  {
    type: "orphan_reconciliation",
    // 07 §6 names no frequency. Hourly: the job lists the whole bucket, so more often is wasted R2 Class A
    // operations, and drift this job exists to catch is not time-critical within the hour.
    intervalMinutes: 60,
    leaseMinutes: 30,
    failureAlertThreshold: 3,
    async run(admin) {
      const result = await runOrphanReconciliation(admin);
      // Only genuine drift (result.alertWorthy) is worth a Critical notification — "should not happen under
      // normal operation" per 07 §6. Routine housekeeping (a scheduled deletion completing, an abandoned
      // upload swept, the first re-trigger of a delete) stays out of alertWorthy — see
      // orphan-reconciliation.ts for exactly which issue types land in which bucket.
      const alerts = result.alertWorthy.length > 0
        ? [{
            eventType: "system.file_drift_detected",
            title: `File/storage drift detected (${result.alertWorthy.length} object${result.alertWorthy.length === 1 ? "" : "s"})`,
            body: result.alertWorthy.map((d) => `${d.issue}: ${d.storage_key}`).join("; "),
          }]
        : [];
      return { result: { ...result }, alerts };
    },
  },
  {
    type: "on_hold_reminders",
    // The ladder is measured in days, so hourly is plenty; a reminder arriving up to an hour late is immaterial.
    intervalMinutes: 60,
    leaseMinutes: 15,
    failureAlertThreshold: 3,
    async run(admin) {
      return { result: { ...(await runOnHoldReminders(admin)) } };
    },
  },
  {
    type: "audit_retention",
    // Old rows only need removing once a day; the windows are days long, so timing within the day is immaterial.
    intervalMinutes: 1440,
    leaseMinutes: 15,
    failureAlertThreshold: 3,
    async run(admin) {
      return { result: { ...(await runAuditRetention(admin)) } };
    },
  },
  {
    type: "milestone_reminders",
    // Deadlines are measured in days; an hourly check puts a notice at most an hour late.
    intervalMinutes: 60,
    leaseMinutes: 15,
    failureAlertThreshold: 3,
    async run(admin) {
      return { result: { ...(await runMilestoneReminders(admin)) } };
    },
  },
  {
    type: "email_retry",
    // Retries are spaced 5 min .. 6 h apart; the 15-minute tick is the finest granularity the Cron Trigger offers.
    intervalMinutes: 15,
    leaseMinutes: 10,
    failureAlertThreshold: 3,
    async run(admin) {
      const { result, alerts } = await runEmailRetry(admin);
      return { result: { ...result }, alerts };
    },
  },
];

export function getJobDefinition(type: string): JobDefinition | undefined {
  return JOB_DEFINITIONS.find((j) => j.type === type);
}
