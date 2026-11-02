import "server-only";
import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createStorageClient, getStorageBucketName } from "@/server/files/storage-client";
import { deleteObjectDirect } from "@/server/files/presign";

export interface ReconciliationIssue {
  storage_key: string;
  issue: string;
}

export interface OrphanReconciliationResult {
  checkedObjectCount: number;
  /** Every row fn_reconcile_file_lifecycle returned this run, unfiltered. */
  allIssues: ReconciliationIssue[];
  /** Subset worth a Critical notification — genuine drift, not routine housekeeping. */
  alertWorthy: ReconciliationIssue[];
  /** storage_keys this run issued a direct R2 delete for, and whether it succeeded. */
  redeleteAttempts: { storage_key: string; succeeded: boolean }[];
}

// fn_reconcile_file_lifecycle (migration 0035) reports four kinds of row.
// Two are routine, expected housekeeping — never alert-worthy on their own:
// 'scheduled_deletion_completed' (a delete finished successfully) and
// 'pending_never_completed' (an abandoned upload was swept). The other two
// are what 07_FILE_STORAGE_SPEC.md §6 / Invariant 17 actually mean by
// "drift" — worth waking someone up for:
const ALERT_WORTHY_ISSUES = new Set(["active_row_missing_object", "deleted_object_still_present"]);

// Rows where R2 still has the object despite the DB saying it shouldn't —
// this job re-triggers the delete directly rather than waiting a second
// time on R2's own lifecycle rule (07 §6: "re-trigger deletion"). Includes
// 'scheduled_deletion_object_still_present', which is NOT itself alert-worthy
// (it's the ordinary state until a delete actually runs) — only recorded as
// alert-worthy if it recurs as 'deleted_object_still_present' on a LATER
// pass, i.e. this same re-trigger already ran once and the object is still
// there. Appropriate for a periodic batch job in a way it would not be for
// the DELETE route itself, which deliberately stays synchronous/fast and
// leaves removal to this job — see src/server/files/presign.ts's
// deleteObjectDirect comment.
const STILL_PRESENT_ISSUES = new Set(["deleted_object_still_present", "scheduled_deletion_object_still_present"]);

async function listAllR2Keys(): Promise<string[]> {
  const client = createStorageClient();
  const bucket = getStorageBucketName();
  const keys: string[] = [];
  let continuationToken: string | undefined;
  do {
    const result = await client.send(new ListObjectsV2Command({
      Bucket: bucket,
      ContinuationToken: continuationToken,
    }));
    for (const obj of result.Contents ?? []) {
      if (obj.Key) keys.push(obj.Key);
    }
    continuationToken = result.IsTruncated ? result.NextContinuationToken : undefined;
  } while (continuationToken);
  return keys;
}

/**
 * Postgres cannot reach R2 directly (see fn_reconcile_file_lifecycle's own
 * comment, migration 0035) — this function is the Worker-side half: list
 * what R2 actually has, pass that to the DB-side compare, then act on what
 * comes back (re-trigger deletes for objects that should be gone but
 * aren't). Called from the cron dispatcher (src/app/api/cron/[job]/route.ts)
 * with an admin (service-role) client.
 */
export async function runOrphanReconciliation(admin: SupabaseClient): Promise<OrphanReconciliationResult> {
  const confirmedKeys = await listAllR2Keys();
  const { data, error } = await admin.rpc("fn_reconcile_file_lifecycle", {
    p_confirmed_active_keys: confirmedKeys,
  });
  if (error) throw new Error(error.message);
  const allIssues: ReconciliationIssue[] = data ?? [];

  const redeleteAttempts: { storage_key: string; succeeded: boolean }[] = [];
  for (const row of allIssues) {
    if (!STILL_PRESENT_ISSUES.has(row.issue)) continue;
    try {
      await deleteObjectDirect(row.storage_key);
      redeleteAttempts.push({ storage_key: row.storage_key, succeeded: true });
    } catch (err) {
      // One failed re-delete must not abort the rest of the batch — logged
      // for investigation; a 'deleted'/'scheduled_for_deletion' row whose
      // object is still present will simply be reported again next run.
      console.error("orphan-reconciliation: re-trigger delete failed", row.storage_key, err);
      redeleteAttempts.push({ storage_key: row.storage_key, succeeded: false });
    }
  }

  return {
    checkedObjectCount: confirmedKeys.length,
    allIssues,
    alertWorthy: allIssues.filter((row) => ALERT_WORTHY_ISSUES.has(row.issue)),
    redeleteAttempts,
  };
}
