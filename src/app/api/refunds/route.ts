import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { requireStepUp } from "@/server/auth/require-step-up";
import { notifyRefundIssued } from "@/server/notifications/domain-events";
import { issueRefundSchema } from "@/validation/payments";

// Invariant 14, and the first real caller of requireStepUp() —
// 04_AUTH_SECURITY_SPEC.md §6 names refund issuance explicitly as a
// step-up-gated action.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = issueRefundSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canIssue } = await supabase.rpc("fn_has_permission", { p_key: "issue_refunds" });
  if (!canIssue) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const stepUpOk = await requireStepUp(user.id, request);
  if (!stepUpOk) {
    return NextResponse.json({ error: "reauthentication required" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: refundId, error } = await admin.rpc("fn_issue_refund", {
    p_payment_id: parsed.data.paymentId,
    p_amount: parsed.data.amount,
    p_reason: parsed.data.reason,
    p_approved_by: user.id,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /not found/i, status: 404, message: "payment not found" },
      { test: /only a verified payment/i, status: 422, message: "only a verified payment can be refunded" },
      { test: /would exceed the payment amount/i, status: 422, message: "refund amount exceeds what remains on this payment" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({
    actorId: user.id,
    action: "REFUND_ISSUED",
    entityType: "refunds",
    entityId: refundId as string,
    metadata: { payment_id: parsed.data.paymentId, amount: parsed.data.amount },
  });

  await notifyRefundIssued(admin, refundId as string);

  return NextResponse.json({ status: "issued", refundId }, { status: 201 });
}
