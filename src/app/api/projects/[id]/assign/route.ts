import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyProjectMemberAssigned } from "@/server/notifications/domain-events";
import { assignMemberSchema } from "@/validation/projects";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid project id" }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  const parsed = assignMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canManage } = await supabase.rpc("fn_has_permission", { p_key: "manage_projects" });
  if (!canManage) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const admin = createAdminClient();
  const { error } = await admin.from("project_members").insert({
    project_id: id,
    user_id: parsed.data.userId,
    role_on_project: parsed.data.roleOnProject,
  });
  if (error) {
    return NextResponse.json({ error: "assignment failed" }, { status: 500 });
  }

  await writeAuditEvent({
    actorId: user.id,
    action: "PROJECT_MEMBER_ASSIGNED",
    entityType: "projects",
    entityId: id,
    metadata: { assigned_user_id: parsed.data.userId, role: parsed.data.roleOnProject },
  });

  await notifyProjectMemberAssigned(admin, id, parsed.data.userId);

  return NextResponse.json({ status: "assigned" }, { status: 201 });
}
