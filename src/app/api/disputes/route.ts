import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { notifyProjectDisputeOpened } from "@/server/notifications/domain-events";
import { openDisputeSchema } from "@/validation/disputes";

/**
 * Open a dispute on a project (Master Spec §13, API contract). Client members of the project's organization, or the team.
 * fn_open_dispute does the authorization AND the state change in one transaction, so there is never a dispute row without the
 * project being paused, or the reverse. It never touches money: a refund is a separate, deliberate action (Invariant 14).
 */
export async function POST(request: NextRequest) {
  const parsed = openDisputeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "a project and a reason are required" }, { status: 400 });

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { data: disputeId, error } = await admin.rpc("fn_open_dispute", {
    p_project_id: parsed.data.projectId, p_actor_id: user.id, p_reason: parsed.data.reason,
    p_description: parsed.data.description ?? null, p_milestone_id: parsed.data.milestoneId ?? null,
  });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only a member/i, status: 403, message: "forbidden" },
      { test: /project not found/i, status: 404, message: "project not found" },
      { test: /already has an open dispute/i, status: 409, message: "this project already has an open dispute" },
      { test: /invalid transition/i, status: 422, message: "a dispute cannot be opened at this stage of the project" },
      { test: /reason|milestone does not belong/i, status: 422, message: "invalid dispute details" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "DISPUTE_OPENED", entityType: "disputes", entityId: disputeId as string, metadata: { project_id: parsed.data.projectId } });
  await notifyProjectDisputeOpened(admin, disputeId as string);
  return NextResponse.json({ status: "open", disputeId }, { status: 201 });
}
