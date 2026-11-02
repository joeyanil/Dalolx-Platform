import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { toSafeApiError } from "@/lib/safe-api-error";
import { loginSchema } from "@/validation/auth";
import { checkRateLimit } from "@/server/rate-limit/limiter";
import { getClientIp } from "@/server/rate-limit/client-ip";

// 03_API_CONTRACTS.md §1: standard Supabase Auth flow; security_events
// insert (login_success/login_failure); 401 invalid creds, 429 rate-limited.
// Rate limiting is now real: checked BEFORE the credential attempt, on both
// dimensions 04_AUTH_SECURITY_SPEC.md §1 names ("rate-limited per IP and per
// account") — a prior session's comment here noted the primitive didn't
// exist yet; zero-trust re-verification of that claim (not just trusting
// it) is what turned "ready for a limiter to read once one is built" into
// this.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const admin = createAdminClient();
  const ip = getClientIp(request);

  // Only PAST failures count toward the budget (both counted-event lists
  // below are login_failure only) — a burst of legitimate successful logins
  // from a shared office IP must never trip this.
  if (ip) {
    const ipCheck = await checkRateLimit(admin, {
      settingKey: "rate_limit.login_attempts_per_15min_per_ip",
      fallbackLimit: 20,
      windowMs: 15 * 60 * 1000,
      countedEventTypes: ["login_failure"],
      ip,
      exceededEventType: "login_rate_limit_exceeded",
    });
    if (!ipCheck.allowed) {
      return NextResponse.json({ error: "too many attempts, try again later" }, { status: 429 });
    }
  }
  const accountCheck = await checkRateLimit(admin, {
    settingKey: "rate_limit.login_attempts_per_15min",
    fallbackLimit: 5,
    windowMs: 15 * 60 * 1000,
    countedEventTypes: ["login_failure"],
    email: parsed.data.email,
    exceededEventType: "login_rate_limit_exceeded",
  });
  if (!accountCheck.allowed) {
    return NextResponse.json({ error: "too many attempts, try again later" }, { status: 429 });
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    await admin.from("security_events").insert({
      event_type: "login_failure",
      ip,
      metadata: { email: parsed.data.email }, // never log the password, ever
    });
    const safe = toSafeApiError(new Error(error.message), [
      { test: /.*/, status: 401, message: "invalid email or password" },
      // Deliberately generic regardless of the real cause (wrong password,
      // unknown email, or a suspended/banned account) — this is the
      // account-enumeration defense flagged as a [RECOMMENDATION] in
      // DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §6. A distinct
      // "your account is suspended" message here would itself leak that the
      // email is registered, which is exactly what this branch exists to
      // avoid — so a suspended account's login attempt (Supabase's own
      // ban_duration mechanism rejects it) falls through to this same
      // generic message too, deliberately, not as an oversight.
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await admin.from("security_events").insert({
    user_id: data.user?.id,
    event_type: "login_success",
    ip,
  });

  return NextResponse.json({ status: "ok" });
}
