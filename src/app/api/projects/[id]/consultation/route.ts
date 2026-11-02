import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { notifyProjectConsultationScheduled } from "@/server/notifications/domain-events";
import { toSafeApiError } from "@/lib/safe-api-error";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid project id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canManage } = await supabase.rpc("fn_has_permission", { p_key: "manage_projects" });
  if (!canManage) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_transition_project_status", {
    p_project_id: id,
    p_new_status: "consultation",
    p_actor_id: user.id,
    p_reason: "team scheduled consultation",
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /invalid transition/i, status: 422, message: "project cannot move to consultation from its current status" },
      { test: /not found/i, status: 404, message: "project not found" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await notifyProjectConsultationScheduled(admin, id);
  return NextResponse.json({ status: "consultation" });
}
