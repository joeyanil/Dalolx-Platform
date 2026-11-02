import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyMilestoneDelivered } from "@/server/notifications/domain-events";
import { grantFileAccessToOrganization } from "@/server/files/grant-access";
import { toSafeApiError } from "@/lib/safe-api-error";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });
// Deliverable files + notes (07_FILE_STORAGE_SPEC.md milestone_deliverable
// category) are optional at the schema level — some milestones (e.g. a
// consulting-hours checkpoint) may have nothing to attach — but the fileIds
// given, if any, are independently re-verified below rather than trusted.
const bodySchema = z.object({
  fileIds: z.array(z.string().uuid()).max(20).default([]),
  notes: z.string().max(4000).optional(),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }
  const body = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body ?? {});
  if (!parsed.success) return NextResponse.json({ error: "invalid input" }, { status: 400 });

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canManage } = await supabase.rpc("fn_has_permission", { p_key: "manage_milestones" });
  if (!canManage) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const admin = createAdminClient();

  const { data: milestone } = await admin.from("milestones").select("project_id").eq("id", id).maybeSingle();
  if (!milestone) return NextResponse.json({ error: "milestone not found" }, { status: 404 });
  const { data: project } = await admin.from("projects").select("organization_id").eq("id", milestone.project_id as string).maybeSingle();

  // Same "never trust a client-supplied file id at face value" posture as
  // fn_send_message's attachment check — each file must genuinely be this
  // user's own completed milestone_deliverable upload before it's linked.
  if (parsed.data.fileIds.length > 0) {
    const { data: files } = await admin
      .from("files")
      .select("id, category, lifecycle_state, uploaded_by")
      .in("id", parsed.data.fileIds);
    const valid = new Set(
      (files ?? [])
        .filter((f) => f.category === "milestone_deliverable" && f.lifecycle_state === "active" && f.uploaded_by === user.id)
        .map((f) => f.id as string)
    );
    const invalid = parsed.data.fileIds.filter((id) => !valid.has(id));
    if (invalid.length > 0) {
      return NextResponse.json({ error: "one or more files are not valid, completed milestone deliverables you uploaded" }, { status: 422 });
    }

    // Table column is `description` (migration 0006); the request/UI-facing
    // name is `notes` since that reads more naturally as a form label.
    const { error: deliverablesError } = await admin.from("milestone_deliverables").insert(
      parsed.data.fileIds.map((fileId) => ({ milestone_id: id, file_id: fileId, description: parsed.data.notes ?? null }))
    );
    if (deliverablesError) {
      return NextResponse.json({ error: "could not record deliverables" }, { status: 500 });
    }

    if (project?.organization_id) {
      await Promise.all(parsed.data.fileIds.map((fileId) =>
        grantFileAccessToOrganization(admin, fileId, project.organization_id as string, user.id)
      ));
    }
  }

  const { error } = await admin.rpc("fn_deliver_milestone", { p_milestone_id: id, p_actor_id: user.id });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /not found/i, status: 404, message: "milestone not found" },
      { test: /cannot be delivered/i, status: 422, message: "milestone cannot be delivered from its current status" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "MILESTONE_DELIVERED", entityType: "milestones", entityId: id });
  await notifyMilestoneDelivered(admin, id);
  return NextResponse.json({ status: "delivered" });
}
