import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyChangeRequestSubmitted } from "@/server/notifications/domain-events";
import { z } from "zod";

const schema = z.object({ projectId: z.string().uuid(), description: z.string().min(1).max(3000) });

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid input" }, { status: 400 });

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Insert via the USER-SCOPED client, not the admin client — this needs no
  // elevated privilege, and change_requests_insert's own RLS check
  // (fn_is_project_accessible) is exactly the right predicate. The admin
  // client was used here previously, which silently bypassed that policy
  // entirely: any authenticated user could submit a change request against
  // any project by supplying an arbitrary projectId. Letting RLS do the
  // enforcement it already exists to do is the fix, per Invariant 0.
  const { data: cr, error } = await supabase
    .from("change_requests")
    .insert({ project_id: parsed.data.projectId, requested_by: user.id, description: parsed.data.description })
    .select("id").single();
  if (error || !cr) {
    const notAccessible = error?.code === "42501" || error?.message?.toLowerCase().includes("row-level security");
    return NextResponse.json(
      { error: notAccessible ? "project not found" : "could not create change request" },
      { status: notAccessible ? 404 : 500 }
    );
  }

  await writeAuditEvent({ actorId: user.id, action: "CHANGE_REQUEST_SUBMITTED", entityType: "change_requests", entityId: cr.id });
  // Notification fan-out reads role_permissions/system_owners under the
  // hood (getUsersWithPermissionIds) — the admin client here is only for
  // that lookup, not to bypass the RLS-enforced insert above, which already
  // went through the user-scoped client per this route's own comment.
  await notifyChangeRequestSubmitted(createAdminClient(), cr.id);
  return NextResponse.json({ status: "pending", changeRequestId: cr.id }, { status: 201 });
}
