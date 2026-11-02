import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/server/supabase/admin-client";
import { isCronAuthorized } from "@/server/jobs/cron-auth";
import { JOB_DEFINITIONS } from "@/server/jobs/registry";
import { runDueJobs } from "@/server/jobs/runner";

/**
 * The single dispatcher the one Cron Trigger calls (01_SYSTEM_ARCHITECTURE.md §7, wrangler.jsonc
 * `triggers.crons`): runs every job whose interval has elapsed, one at a time, each under its own lease.
 *
 * Called in-process by the Worker's `scheduled()` handler (worker.ts → src/server/jobs/scheduled.ts) with
 * the CRON_SECRET bearer, so it goes through exactly the same auth as an external caller. A non-2xx
 * answer makes that handler throw, which Cloudflare records as a failed cron invocation.
 */
export async function POST(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const reports = await runDueJobs(createAdminClient(), JOB_DEFINITIONS);
  const anyFailed = reports.some((r) => r.status === "failed");
  return NextResponse.json(
    { status: anyFailed ? "failed" : "ok", ran: reports.map(({ job, status, jobRunId, error }) => ({ job, status, jobRunId, error })) },
    { status: anyFailed ? 500 : 200 },
  );
}
