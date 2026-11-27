import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { recordSecurityEvent } from "@/server/audit/security-event";
import { getClientIp } from "@/server/rate-limit/client-ip";
import { toSafeApiError } from "@/lib/safe-api-error";
import { notifySupportRequestUpdated } from "@/server/notifications/domain-events";
import { supportIdSchema, updateSupportSchema } from "@/validation/support";

/**
 * The team handles a request: status, assignee ("me" / a team user / null) and the single response the client will see.
 * Needs `manage_projects` or founder/owner (no support permission exists). The database re-checks everything, including that the
 * assignee is an active team member and that a closed request cannot change. The client is told when the answer or status changes.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const [{ data: canHandle }, { data: founderTier }] = await Promise.all([supabase.rpc("fn_has_permission", { p_key: "manage_projects" }), supabase.rpc("fn_is_founder_or_owner")]);
  if (canHandle !== true && founderTier !== true) {
    await recordSecurityEvent(admin, { userId: user.id, eventType: "forbidden_support_handling", ip: getClientIp(request), metadata: { request_id: id } });
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  if (!supportIdSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const parsed = updateSupportSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "nothing valid to update (status, a response of 1-2000 characters, or an assignee)" }, { status: 400 });

  const d = parsed.data;
  const assignee = d.assignee === "me" ? user.id : d.assignee;
  const { data: result, error } = await admin.rpc("fn_update_support_request", {
    p_actor: user.id, p_id: id, p_status: d.status ?? null, p_response: d.response ?? null, p_assigned_to: assignee ?? null, p_set_assignee: d.assignee !== undefined,
  });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only the team/i, status: 403, message: "forbidden" },
      { test: /support request not found/i, status: 404, message: "support request not found" },
      { test: /is closed/i, status: 409, message: "this request is closed" },
      { test: /nothing to update|invalid status/i, status: 400, message: "invalid update" },
      { test: /response must|only be assigned/i, status: 422, message: "invalid update" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  const r = (result ?? {}) as { changed?: boolean; status?: string; status_changed?: boolean; response_changed?: boolean; assignee_changed?: boolean };
  if (!r.changed) return NextResponse.json({ status: "unchanged" });

  await writeAuditEvent({
    actorId: user.id, action: "SUPPORT_REQUEST_UPDATED", entityType: "support_requests", entityId: id,
    metadata: { status: r.status, status_changed: r.status_changed === true, response_changed: r.response_changed === true, assignee_changed: r.assignee_changed === true },
  });
  if (r.status_changed || r.response_changed) await notifySupportRequestUpdated(admin, id, { responseChanged: r.response_changed === true });
  return NextResponse.json({ status: "updated" });
}
