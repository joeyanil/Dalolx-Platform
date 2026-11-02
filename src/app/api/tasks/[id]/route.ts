import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { notifyTaskAssigned } from "@/server/notifications/domain-events";
import { canManageTasks, isTeamActor, refuseTaskManagement, TASK_ERROR_PATTERNS } from "@/server/tasks/guard";
import { taskIdSchema, taskStatusSchema, taskFieldsSchema } from "@/validation/tasks";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Two kinds of change, never mixed in one call:
 *   { status }                         the ASSIGNEE moves their own task, or a project manager moves any task (fn_set_task_status decides);
 *   { title?, assigneeId?, dueDate? }  project managers only (fn_update_task); a new assignee other than the caller is notified.
 */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();

  if (!taskIdSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const body = await request.json().catch(() => null);
  const status = taskStatusSchema.safeParse(body);
  const fields = taskFieldsSchema.safeParse(body);
  // A malformed body is a 400 for everyone, before any role check decides between the two kinds of change.
  if (!status.success && !fields.success) return NextResponse.json({ error: "send a status, or a title (2–140 characters), assignee or due date" }, { status: 400 });

  if (status.success) {
    if (!(await isTeamActor(supabase))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const { data: previous, error } = await admin.rpc("fn_set_task_status", { p_actor: user.id, p_task_id: id, p_status: status.data.status });
    if (error) {
      const safe = toSafeApiError(new Error(error.message), TASK_ERROR_PATTERNS);
      return NextResponse.json({ error: safe.error }, { status: safe.status });
    }
    if (previous !== status.data.status) {
      await writeAuditEvent({ actorId: user.id, action: "TASK_UPDATED", entityType: "project_tasks", entityId: id, metadata: { status_from: previous, status_to: status.data.status } });
    }
    return NextResponse.json({ status: status.data.status });
  }

  if (!(await canManageTasks(supabase))) return refuseTaskManagement(request, admin, user.id, "update");
  if (!fields.success) return NextResponse.json({ error: "invalid input" }, { status: 400 });

  const { data: current } = await admin.from("project_tasks").select("title, assignee_id, due_date").eq("id", id).maybeSingle();
  if (!current) return NextResponse.json({ error: "task not found" }, { status: 404 });
  const next = {
    title: fields.data.title ?? (current.title as string),
    assignee: fields.data.assigneeId !== undefined ? fields.data.assigneeId : (current.assignee_id as string | null),
    due: fields.data.dueDate !== undefined ? fields.data.dueDate : (current.due_date as string | null),
  };
  const { data: previousAssignee, error } = await admin.rpc("fn_update_task", { p_actor: user.id, p_task_id: id, p_title: next.title, p_assignee: next.assignee, p_due: next.due });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), TASK_ERROR_PATTERNS);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "TASK_UPDATED", entityType: "project_tasks", entityId: id, metadata: { fields: Object.keys(fields.data), assignee_from: previousAssignee ?? null, assignee_to: next.assignee } });
  if (next.assignee && next.assignee !== user.id && next.assignee !== previousAssignee) await notifyTaskAssigned(admin, id, next.assignee);
  return NextResponse.json({ status: "updated" });
}

/** Project managers only. A task is removed outright (it is internal work tracking, not a record of anything the client agreed to). */
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!(await canManageTasks(supabase))) return refuseTaskManagement(request, admin, user.id, "delete");

  if (!taskIdSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const { error } = await admin.rpc("fn_delete_task", { p_actor: user.id, p_task_id: id });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), TASK_ERROR_PATTERNS);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }
  await writeAuditEvent({ actorId: user.id, action: "TASK_DELETED", entityType: "project_tasks", entityId: id });
  return NextResponse.json({ status: "deleted" });
}
