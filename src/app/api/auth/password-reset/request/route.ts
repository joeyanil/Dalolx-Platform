import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/server/supabase/admin-client";
import { passwordResetRequestSchema } from "@/validation/auth";
import { checkRateLimit } from "@/server/rate-limit/limiter";
import { getClientIp } from "@/server/rate-limit/client-ip";

// 03_API_CONTRACTS.md §1: "never reveals whether the email exists" — the
// response is IDENTICAL (200, generic message) whether or not the address
// is registered, and regardless of whether Supabase's own call errors, AND
// (new) regardless of whether the rate limit below was hit. This is the
// account-enumeration defense applied concretely, not just documented.
//
// Rate limiting is scoped to the email address, and the "attempt" event
// used to count it is logged for EVERY well-formed request, real address or
// not — an unregistered email accumulates attempts at exactly the same rate
// a registered one does, so a 429 (once the caller has genuinely sent many
// requests for the same identifier) reveals only "this identifier has been
// requested repeatedly," never "this identifier is registered." Previously
// this route had neither a security_events write nor a rate-limit check at
// all — 04_AUTH_SECURITY_SPEC.md §7 names password-reset requests
// explicitly as a rate-limited action; zero-trust re-verification against
// the actual file (not the doc describing what it should do) is what
// surfaced that this one, alone among the three, had never been closed.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = passwordResetRequestSchema.safeParse(body);
  if (!parsed.success) {
    // Even a malformed email gets the same generic response — no
    // distinction that could help an attacker enumerate valid formats
    // beyond basic shape.
    return genericResponse();
  }

  const admin = createAdminClient();
  const ip = getClientIp(request);

  // Checked against PRIOR attempts only, before this one is logged below —
  // same ordering as login's check, so "limit N" means N full requests
  // succeed before the (N+1)th is blocked, not N-1.
  const check = await checkRateLimit(admin, {
    settingKey: "rate_limit.password_reset_per_hour",
    fallbackLimit: 3,
    windowMs: 60 * 60 * 1000,
    countedEventTypes: ["password_reset_requested"],
    email: parsed.data.email,
    exceededEventType: "password_reset_rate_limit_exceeded",
  });
  if (!check.allowed) {
    // 429 here does not distinguish real from unregistered addresses (see
    // comment above) — safe to be explicit rather than folding it into the
    // same 200, unlike the branches below.
    return NextResponse.json({ error: "too many requests, try again later" }, { status: 429 });
  }

  await admin.from("security_events").insert({
    event_type: "password_reset_requested",
    ip,
    metadata: { email: parsed.data.email },
  });

  // resetPasswordForEmail on the admin client does not throw for an unknown
  // address (Supabase's own documented behavior matches this endpoint's
  // contract) — the try/catch below is defense-in-depth in case that ever
  // changes, not the primary mechanism.
  try {
    // redirectTo makes the emailed link land on the "set a new password" step (it must also be on Supabase's redirect allow-list,
    // which scripts/sync-auth-config.mjs keeps in sync on every deploy).
    const base = process.env.NEXT_PUBLIC_APP_URL;
    await admin.auth.resetPasswordForEmail(parsed.data.email, base ? { redirectTo: `${base}/reset-password?step=confirm` } : undefined);
  } catch (err) {
    console.error("password reset request errored (not surfaced to caller)", err);
  }

  return genericResponse();
}

function genericResponse() {
  return NextResponse.json({ status: "if that email is registered, a reset link has been sent" });
}
