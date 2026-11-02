import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyPaymentVerified } from "@/server/notifications/domain-events";
import { verifyPaymentSchema } from "@/validation/payments";
import { toSafeApiError } from "@/lib/safe-api-error";

/**
 * The single highest-scrutiny endpoint in the platform (Invariant 4).
 * Contract: 03_API_CONTRACTS.md §5. Idempotency: a second verify on an
 * already-verified payment is a safe no-op — fn_verify_payment (migration
 * 0012) handles that; this route surfaces it as 200, not an error, per the
 * blueprint §7 API inventory entry for this endpoint.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = verifyPaymentSchema.safeParse({ paymentId: id });
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid payment id" }, { status: 422 });
  }

  // Layer 1: is there even a session, and does RBAC say this role may verify?
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canVerify } = await supabase.rpc("fn_has_permission", { p_key: "verify_payments" });
  if (!canVerify) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  // Layer 2: the actual mutation, via the one sanctioned function — never a
  // raw UPDATE payments SET status='verified' anywhere, including here.
  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_verify_payment", {
    p_payment_id: parsed.data.paymentId,
    p_verifier_id: user.id,
  });

  if (error) {
    // Blocker 6/7 fix: the raw DB error message was previously echoed
    // straight to the client (`error: error.message`) — a real information-
    // disclosure gap found and closed during remediation, not a
    // hypothetical example. toSafeApiError() maps only the two known,
    // deliberate error shapes fn_verify_payment raises to a safe status +
    // message; anything unmatched falls through to a generic 500 rather
    // than ever forwarding raw Postgres error text.
    const safe = toSafeApiError(new Error(error.message), [
      { test: /not found/i, status: 404, message: "payment not found" },
      { test: /only a submitted payment/i, status: 422, message: "payment is not in a verifiable state" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  // Audit event uses the action name only — no duplicated payment record
  // (Invariant 11 minimization).
  await writeAuditEvent({
    actorId: user.id,
    action: "ADMIN_APPROVED_PAYMENT",
    entityType: "payments",
    entityId: parsed.data.paymentId,
  });
  await notifyPaymentVerified(admin, parsed.data.paymentId);

  return NextResponse.json({ status: "verified" });
}
