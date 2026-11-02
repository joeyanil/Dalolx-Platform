import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { createInvitationSchema } from "@/validation/auth";

// 04_AUTH_SECURITY_SPEC.md §2: founder/owner sends an invite with a
// pre-selected role. All the actual authorization/founder-approval logic
// lives in fn_create_invitation (migration 0018) — this route is
// intentionally thin, per the API pipeline in
// DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §7.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = createInvitationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { data: invitationId, error } = await admin.rpc("fn_create_invitation", {
    p_email: parsed.data.email,
    p_role_key: parsed.data.roleKey,
    p_invited_by: user.id,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /founder or owner/i, status: 403, message: "forbidden" },
      { test: /owner may invite a founder/i, status: 403, message: "only the owner may invite a founder-tier member" },
      { test: /unknown role/i, status: 422, message: "unknown role" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({
    actorId: user.id,
    action: "TEAM_INVITATION_SENT",
    entityType: "invitations",
    entityId: invitationId as string,
  });

  return NextResponse.json({ status: "sent", invitationId }, { status: 201 });
}
