import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { notifyDisputeResolved } from "@/server/notifications/domain-events";
import { resolveDisputeSchema } from "@/validation/disputes";

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * Resolve a dispute — founder/owner only (API contract; permission matrix "Resolve disputes"). fn_resolve_dispute resolves the
 * dispute, resumes the project and un-sticks a disputed milestone in ONE transaction (migration 0052). It never creates a refund
 * (Invariant 14); money is a separate action.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });

  const parsed = resolveDisputeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "a resolution is required" }, { status: 400 });

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: isFounderOrOwner } = await supabase.rpc("fn_is_founder_or_owner");
  if (isFounderOrOwner !== true) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const admin = createAdminClient();
  const { data: projectId, error } = await admin.rpc("fn_resolve_dispute", {
    p_dispute_id: id, p_actor_id: user.id, p_resolution: parsed.data.resolution, p_outcome: parsed.data.outcome,
  });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only a founder/i, status: 403, message: "forbidden" },
      { test: /dispute not found/i, status: 404, message: "dispute not found" },
      { test: /already resolved/i, status: 409, message: "dispute already resolved" },
      { test: /invalid transition/i, status: 422, message: "project could not resume from the disputed state" },
      { test: /resolution of|outcome must/i, status: 422, message: "invalid resolution" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "DISPUTE_RESOLVED", entityType: "disputes", entityId: id, metadata: { project_id: projectId, outcome: parsed.data.outcome } });
  await notifyDisputeResolved(admin, id);
  return NextResponse.json({ status: "resolved" });
}
