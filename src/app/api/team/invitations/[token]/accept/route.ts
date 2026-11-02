import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { acceptInvitationSchema } from "@/validation/auth";

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = acceptInvitationSchema.safeParse({ token });
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid token" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_accept_invitation", {
    p_token: parsed.data.token,
    p_accepting_user_id: user.id,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /not found/i, status: 404, message: "invitation not found" },
      { test: /already accepted/i, status: 409, message: "invitation already accepted" },
      { test: /expired/i, status: 410, message: "invitation expired" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({
    actorId: user.id,
    action: "TEAM_INVITATION_ACCEPTED",
    entityType: "invitations",
  });

  return NextResponse.json({ status: "accepted" });
}
