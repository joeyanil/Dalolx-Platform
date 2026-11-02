import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/server/supabase/admin-client";
import { isCronAuthorized } from "@/server/jobs/cron-auth";
import { getJobDefinition } from "@/server/jobs/registry";
import { runJob } from "@/server/jobs/runner";

/**
 * Manual trigger for ONE job (operators, drills, "run it now"). Scheduled execution goes through
 * POST /api/cron/dispatch, which decides which jobs are due; both share the same runner, lease and
 * failure alerting (src/server/jobs/runner.ts), so a manual run can never overlap a scheduled one.
 *
 * AUTH: never publicly triggerable — it runs with the service role. Bearer CRON_SECRET, fail closed
 * (src/server/jobs/cron-auth.ts). Auth is checked before any DB access or job lookup.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ job: string }> }) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { job } = await params;
  const def = getJobDefinition(job);
  if (!def) {
    return NextResponse.json({ error: `unknown job type: ${job}` }, { status: 404 });
  }

  const report = await runJob(createAdminClient(), def);
  switch (report.status) {
    case "succeeded":
      return NextResponse.json({ status: "succeeded", jobRunId: report.jobRunId, ...report.result });
    case "skipped_locked":
      return NextResponse.json({ status: "skipped_locked", error: "another run of this job is in progress" }, { status: 409 });
    default:
      return NextResponse.json({ status: "failed", jobRunId: report.jobRunId, error: report.error }, { status: 500 });
  }
}
