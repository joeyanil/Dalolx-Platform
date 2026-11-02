import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { notifyTaskAssigned } from "@/server/notifications/domain-events";
import { canManageTasks, refuseTaskManagement, TASK_ERROR_PATTERNS } from "@/server/tasks/guard";
import { createTaskSchema } from "@/validation/tasks";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * A project manager (manage_projects, or founder/owner) creates an internal task on a project. The assignee must be a team member
 * (function + trigger). Assigning someone else notifies them; assigning yourself does not. Tasks are never visible to clients.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  if (!(await canManageTasks(supabase))) return refuseTaskManagement(request, admin, user.id, "create");

  if (!paramsSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid project id" }, { status: 400 });
  const parsed = createTaskSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "give the task a title (2–140 characters); the due date must be a real date from 2020 on" }, { status: 400 });
  const d = parsed.data;

  const { data: taskId, error } = await admin.rpc("fn_create_task", {
    p_actor: user.id, p_project_id: id, p_title: d.title, p_assignee: d.assigneeId, p_due: d.dueDate,
  });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), TASK_ERROR_PATTERNS);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "TASK_CREATED", entityType: "project_tasks", entityId: taskId as string, metadata: { project_id: id, assignee_id: d.assigneeId, due_date: d.dueDate } });
  if (d.assigneeId && d.assigneeId !== user.id) await notifyTaskAssigned(admin, taskId as string, d.assigneeId);
  return NextResponse.json({ id: taskId }, { status: 201 });
}
