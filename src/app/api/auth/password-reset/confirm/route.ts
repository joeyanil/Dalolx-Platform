import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { passwordResetConfirmSchema } from "@/validation/auth";

// 03_API_CONTRACTS.md §1: token valid+unexpired, new password meets policy;
// password updated, ALL OTHER SESSIONS REVOKED. Supabase's own password-
// recovery flow: the client exchanges the emailed token for a recovery
// session first (client-side, via supabase.auth.exchangeCodeForSession or
// the recovery redirect), then calls updateUser({password}) — this route
// models the server-side half: given an already-established recovery
// session, sets the new password and revokes other sessions.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = passwordResetConfirmSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    // The "token" in this contract is the recovery session itself,
    // established client-side before this route is called — no session
    // means no valid recovery flow in progress.
    return NextResponse.json({ error: "invalid or expired token" }, { status: 400 });
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.newPassword });
  if (error) {
    return NextResponse.json({ error: "invalid or expired token" }, { status: 400 });
  }

  const admin = createAdminClient();
  // Revoke every other session for this user — Supabase's admin API scope
  // "others" does exactly this without also killing the session that just
  // performed the reset.
  await admin.auth.admin.signOut(user.id, "others");
  await admin.from("security_events").insert({ user_id: user.id, event_type: "password_reset_confirmed" });

  return NextResponse.json({ status: "ok" });
}
