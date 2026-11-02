import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { acceptOrganizationInvitationSchema } from "@/validation/organizations";

// Not itself named in 03_API_CONTRACTS.md §2 (only creation is) — the same
// gap §12's team-invitation row didn't have (it names both halves). An
// invite with no way to activate it isn't a real feature, so this exists
// following the exact shape POST /api/team/invitations/:token/accept
// already established.
//
// Deliberately different account-creation model than the team-invite
// accept flow, though: a team invitee has no account yet ("creates account
// + user_roles", 03 §12) because 04_AUTH_SECURITY_SPEC.md §4.4 says team
// members are never self-registered. A client co-worker is the opposite
// case — clients always self-register (same doc, same section) — so this
// route expects the invitee to already be signed in (having registered
// normally via POST /api/auth/register) and just adds them to the
// organization; it does not create an account on their behalf.
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = acceptOrganizationInvitationSchema.safeParse({ token });
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid token" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_accept_organization_invitation", {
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
    action: "ORGANIZATION_MEMBER_JOINED",
    entityType: "organization_invitations",
  });

  return NextResponse.json({ status: "accepted" });
}
