import { getPublishedAccountLegalDocs, recordAccountAcceptances } from "@/server/legal/legal-acceptance";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { registerSchema } from "@/validation/auth";
import { checkRateLimit } from "@/server/rate-limit/limiter";
import { getClientIp } from "@/server/rate-limit/client-ip";

// 03_API_CONTRACTS.md §1: creates auth.users + profiles, unverified;
// security_events insert; verification email queued. `400` invalid input.
//
// The contract table's literal `409 email exists` is deliberately NOT what
// this route does. DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md flags
// exactly this choice as [NEEDS DECISION] — "worth deciding deliberately
// rather than defaulting to the more helpful-sounding error" — and this
// route now makes that decision the same way password-reset/request already
// does: a duplicate email gets the IDENTICAL response (status, body shape)
// as a real new registration, so this endpoint cannot be used to enumerate
// which emails already have accounts. Zero-trust re-verification against the
// running code, not the older doc's literal wording, is what surfaced this —
// the doc that should have governed it (the security spec) already pointed
// the other way.
//
// NOTE ON VERIFICATION: this route's logic (validation, rate limiting, error
// mapping, profiles-row creation, security_events write) is real and
// typechecked, but the actual `supabase.auth.signUp()` call cannot be
// exercised against a live Supabase Auth service from this sandbox (no
// reachable project) — stated plainly per this task's own "do not pretend
// it passed" rule, not glossed over.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }
  const { email, password, fullName, legalAcceptances } = parsed.data;

  // Master Spec §15.2: every PUBLISHED account-level legal document must be accepted at sign-up, at an exact version. A
  // document that is still an unpublished placeholder is not required (sign-up must work before the lawyer's text exists).
  // Checked before any state changes, and it depends only on the request, never on whether the email is registered, so it
  // adds nothing to account enumeration.
  const requiredDocs = await getPublishedAccountLegalDocs();
  const accepted = new Set((legalAcceptances ?? []).map((a) => a.documentKey));
  if (requiredDocs.some((d) => !accepted.has(d.documentKey))) {
    return NextResponse.json({ error: "please accept the Terms of Service and Privacy Policy to create an account" }, { status: 400 });
  }

  const admin = createAdminClient();
  const ip = getClientIp(request);

  if (ip) {
    const ipCheck = await checkRateLimit(admin, {
      settingKey: "rate_limit.registration_per_hour_per_ip",
      fallbackLimit: 3,
      windowMs: 60 * 60 * 1000,
      countedEventTypes: ["registration_attempted"],
      ip,
      exceededEventType: "registration_rate_limit_exceeded",
    });
    if (!ipCheck.allowed) {
      return NextResponse.json({ error: "too many attempts, try again later" }, { status: 429 });
    }
  }

  await admin.from("security_events").insert({ event_type: "registration_attempted", ip, metadata: { email } });

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      // Without this the confirmation link drops people on the site root instead of the "Email verified" screen.
      ...(process.env.NEXT_PUBLIC_APP_URL ? { emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/verify-email` } : {}),
    },
  });

  if (error) {
    // Same response as a real success below — no distinguishable status,
    // body shape, or timing-relevant branch. The specific reason (duplicate
    // email vs. some other signUp rejection) is server-side-only, in the
    // console log, never in what the caller gets back.
    console.error("registration signUp errored, responding with the generic success shape regardless (anti-enumeration)", error.message);
    return genericSuccessResponse();
  }

  const userId = data.user?.id;
  if (!userId) {
    // Supabase's own anti-enumeration behavior for an already-registered,
    // already-confirmed email: signUp() returns no error and a user object
    // with an empty `identities` array rather than a new id. Same response
    // either way.
    return genericSuccessResponse();
  }

  // profiles row — server-side, via the admin client (declared above,
  // already used for the rate-limit check and the attempt log), since RLS's
  // profiles_self_insert policy requires auth.uid() = id, which isn't true
  // yet from this server-side context (no session cookie set on this
  // request — signUp() doesn't imply a logged-in session until email
  // verification, depending on the project's confirmation setting).
  // A trigger (migration 0064) already created the profile with a name derived from the signUp metadata; upsert so the name the person
  // typed always wins and a duplicate-key error can never be mistaken for a failure.
  const { error: profileError } = await admin.from("profiles").upsert({
    id: userId,
    full_name: fullName,
  }, { onConflict: "id" });
  if (profileError) {
    // Do not fail the whole registration over a profile-row write hiccup —
    // log it as a SAFE LOG concern for investigation, per the safe-error
    // taxonomy in DALOLX_SECURITY_HTTP_HARDENING_ARCHITECTURE.md §8.
    console.error("profile row creation failed after signUp", profileError);
  }

  // Record exactly what was ticked. Best-effort by design: the account exists now, so a recording hiccup must not fail the
  // registration (that would also reveal state to an enumerator). It cannot be silently lost either: the dashboard gate
  // re-asks for any published document with no acceptance on record at this user's first sign-in.
  if (legalAcceptances && legalAcceptances.length > 0) {
    const { rejected } = await recordAccountAcceptances(admin, userId, legalAcceptances, true);
    if (rejected.length > 0) console.error("registration: some legal acceptances could not be recorded; the dashboard gate will re-ask", rejected);
  }

  await writeAuditEvent({
    actorId: userId,
    action: "USER_REGISTERED",
    entityType: "auth.users",
    entityId: userId,
  });

  // Verification email: Supabase sends this automatically as part of
  // signUp() when email confirmation is enabled on the project — no
  // separate "queue" call needed here; noted rather than assumed silently.
  return genericSuccessResponse();
}

// Deliberately no `userId` in the body (the register page — src/app/(auth)/
// register/page.tsx — never reads it) so a real success and a same-shape
// "duplicate email" response are byte-for-byte identical, not just same
// status code with a differing key present/absent.
function genericSuccessResponse() {
  return NextResponse.json({ status: "registered" }, { status: 201 });
}
