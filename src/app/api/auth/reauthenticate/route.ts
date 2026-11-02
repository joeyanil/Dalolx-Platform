import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { reauthenticateSchema } from "@/validation/auth";
import { checkRateLimit } from "@/server/rate-limit/limiter";
import { getClientIp } from "@/server/rate-limit/client-ip";

// 04_AUTH_SECURITY_SPEC.md §6 / 03_API_CONTRACTS.md §1: verifies the current
// password and issues a short-lived step-up token, required immediately
// before owner/security-setting changes, refund issuance, founder-
// permission changes, credential rotation, or ownership transfer.
//
// Re-verifies a real password via signInWithPassword, exactly like login —
// but unlike login, this previously had neither a failure log nor a rate
// limit anywhere, despite being reachable by anyone holding a stolen-but-
// still-valid session cookie (e.g. via XSS): a session alone would let an
// attacker hammer THIS endpoint to brute-force the account password without
// ever touching /api/auth/login. Zero-trust re-verification, not 04 §7's
// literal abuse-control table (which doesn't name this route by name),
// surfaced this — treated as the same risk class as login and rate-limited
// the same way, per-account, rather than left as a gap because no doc
// happened to spell it out.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = reauthenticateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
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
    countedEventTypes: ["reauthentication_failure"],
    userId: user.id,
    exceededEventType: "reauthentication_rate_limit_exceeded",
  });
  if (!check.allowed) {
    return NextResponse.json({ error: "too many attempts, try again later" }, { status: 429 });
  }

  // Verifying "the current password" without a dedicated Supabase endpoint
  // for it: re-running signInWithPassword against the same credentials is
  // the documented pattern (it doesn't disturb the existing session, it
  // simply confirms the password is correct right now).
  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: parsed.data.currentPassword,
  });
  if (verifyError) {
    await admin.from("security_events").insert({ user_id: user.id, event_type: "reauthentication_failure", ip });
    return NextResponse.json({ error: "failed" }, { status: 401 });
  }

  const { data: token, error } = await admin.rpc("fn_issue_reauth_token", { p_user_id: user.id });
  if (error || !token) {
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }

  await admin.from("security_events").insert({ user_id: user.id, event_type: "reauthentication_success", ip });

  const response = NextResponse.json({ status: "ok" });
  // HttpOnly, short-lived, Secure — mirrors the primary session cookie's
  // hardening from DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §4.
  response.cookies.set("dalolx_step_up", String(token), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 600, // 10 minutes — matches fn_issue_reauth_token's own expiry
    path: "/",
  });
  return response;
}
