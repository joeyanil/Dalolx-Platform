import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";

const paramsSchema = z.object({ id: z.string().uuid() });

/** Resume a project from ON HOLD back to the state it was held from. Team only (`manage_projects`). Never automatic. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid project id" }, { status: 400 });

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canManage } = await supabase.rpc("fn_has_permission", { p_key: "manage_projects" });
  if (!canManage) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { reason?: unknown } | null;
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : null;

  const admin = createAdminClient();
  const { data: resumedTo, error } = await admin.rpc("fn_resume_project", {
    p_project_id: id, p_actor_id: user.id, p_reason: reason,
  });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /not on hold/i, status: 422, message: "this project is not on hold" },
      { test: /not found/i, status: 404, message: "project not found" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "PROJECT_RESUMED_FROM_HOLD", entityType: "projects", entityId: id, metadata: { resumed_to: resumedTo } });
  return NextResponse.json({ status: resumedTo });
}
