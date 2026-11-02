import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { changePasswordSchema } from "@/validation/auth";
import { checkRateLimit } from "@/server/rate-limit/limiter";
import { getClientIp } from "@/server/rate-limit/client-ip";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyPasswordChanged } from "@/server/notifications/domain-events";

/**
 * Change the signed-in user's password (Master Spec §8.1 Settings). Zero-trust shape, same reasoning as /reauthenticate:
 *  - the CURRENT password is re-verified first, so a stolen session cookie alone cannot take the account over;
 *  - that check is rate-limited per account (same budget as login) because it is a password oracle;
 *  - the new password must satisfy the one platform policy (12+, upper, lower, digit) and differ from the old one;
 *  - every OTHER session is signed out (a thief's session dies), the current one stays;
 *  - the change is audited and the user is told (Critical notice), so an unexpected change is noticed.
 */
export async function POST(request: NextRequest) {
  const parsed = changePasswordSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const ip = getClientIp(request);

  const check = await checkRateLimit(admin, {
    settingKey: "rate_limit.login_attempts_per_15min",
    fallbackLimit: 5,
    windowMs: 15 * 60 * 1000,
    countedEventTypes: ["password_change_failure"],
    userId: user.id,
    exceededEventType: "password_change_rate_limit_exceeded",
  });
  if (!check.allowed) return NextResponse.json({ error: "too many attempts, try again later" }, { status: 429 });

  const { error: verifyError } = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.currentPassword });
  if (verifyError) {
    await admin.from("security_events").insert({ user_id: user.id, event_type: "password_change_failure", ip });
    return NextResponse.json({ error: "current password is incorrect" }, { status: 401 });
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(user.id, { password: parsed.data.newPassword });
  if (updateError) return NextResponse.json({ error: "could not change password" }, { status: 500 });

  // Kill every other session; keep this one. If this fails the password HAS changed, so report success but log loudly.
  const { error: signOutError } = await supabase.auth.signOut({ scope: "others" });
  if (signOutError) console.error("change-password: password changed but other sessions could not be revoked", signOutError.message);

  await admin.from("security_events").insert({ user_id: user.id, event_type: "password_changed", ip });
  await writeAuditEvent({ actorId: user.id, action: "PASSWORD_CHANGED", entityType: "profiles", entityId: user.id, retentionClass: "security" });
  await notifyPasswordChanged(admin, user.id);

  return NextResponse.json({ status: "changed", otherSessionsRevoked: !signOutError });
}
