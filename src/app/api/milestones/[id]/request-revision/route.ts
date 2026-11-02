import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyMilestoneRevisionRequested } from "@/server/notifications/domain-events";
import { toSafeApiError } from "@/lib/safe-api-error";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });
const bodySchema = z.object({ comment: z.string().max(2000).optional() });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }
  const body = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // See approve/route.ts's comment — same missing-gate class, same fix.
  const { data: visible } = await supabase.from("milestones").select("id").eq("id", id).maybeSingle();
  if (!visible) return NextResponse.json({ error: "milestone not found" }, { status: 404 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_respond_to_milestone", {
    p_milestone_id: id,
    p_actor_id: user.id,
    p_decision: "request_revision",
    p_comment: parsed.data.comment ?? null,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      // Phase 10 (F-11/migration 0039): not a member of the project's client organization.
      { test: /client organization/i, status: 403, message: "forbidden" },
      { test: /not found/i, status: 404, message: "milestone not found" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "MILESTONE_REVISION_REQUESTED", entityType: "milestones", entityId: id });
  await notifyMilestoneRevisionRequested(admin, id, parsed.data.comment ?? null);
  return NextResponse.json({ status: "request_revision" });
}
