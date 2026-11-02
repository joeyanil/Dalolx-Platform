import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { supportIdSchema } from "@/validation/support";

/**
 * A member of the client organization closes their own request. Closed is final for everyone (the team cannot reopen it either);
 * to add something later the client sends a follow-up request. fn_close_support_request enforces membership and the state.
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!supportIdSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_close_support_request", { p_actor: user.id, p_id: id });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only a member/i, status: 403, message: "forbidden" },
      { test: /support request not found/i, status: 404, message: "support request not found" },
      { test: /already closed/i, status: 409, message: "this request is already closed" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }
  await writeAuditEvent({ actorId: user.id, action: "SUPPORT_REQUEST_CLOSED", entityType: "support_requests", entityId: id });
  return NextResponse.json({ status: "closed" });
}
