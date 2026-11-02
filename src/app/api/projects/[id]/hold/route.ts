import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyProjectOnHold } from "@/server/notifications/domain-events";
import { toSafeApiError } from "@/lib/safe-api-error";

const paramsSchema = z.object({ id: z.string().uuid() });
const bodySchema = z.object({
  waitingOn: z.enum(["client", "team", "payment", "external_dependency"]),
  reason: z.string().trim().max(500).optional(),
});

/**
 * Put a project ON HOLD (05_PROJECT_WORKFLOW_SPEC.md "ON_HOLD": required data waiting_on). Team only
 * (`manage_projects`). Which states may be held is decided by fn_transition_project_status, not here — this route
 * cannot bypass the state machine. Starting the hold starts the reminder ladder (src/server/jobs/on-hold-reminders.ts).
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid project id" }, { status: 400 });

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canManage } = await supabase.rpc("fn_has_permission", { p_key: "manage_projects" });
  if (!canManage) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "waitingOn must be client, team, payment or external_dependency" }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_hold_project", {
    p_project_id: id,
    p_actor_id: user.id,
    p_waiting_on: parsed.data.waitingOn,
    p_reason: parsed.data.reason ?? null,
  });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /invalid transition/i, status: 422, message: "this project cannot be put on hold from its current status" },
      { test: /not found/i, status: 404, message: "project not found" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({
    actorId: user.id, action: "PROJECT_PUT_ON_HOLD", entityType: "projects", entityId: id,
    metadata: { waiting_on: parsed.data.waitingOn },
  });
  await notifyProjectOnHold(admin, id, parsed.data.waitingOn);
  return NextResponse.json({ status: "on_hold", waitingOn: parsed.data.waitingOn });
}
