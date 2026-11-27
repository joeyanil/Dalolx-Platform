import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { isEmailVerified } from "@/server/auth/require-verified";
import { notifyPaymentSubmitted } from "@/server/notifications/domain-events";
import { submitPaymentSchema } from "@/validation/payments";

// Client-facing: submit a payment for verification, together with its
// evidence (payment_proofs — 08_PAYMENT_COMMERCIAL_SPEC.md §7). status is
// always 'submitted' at creation — the RLS policy on payments (migration
// 0013) already enforces this at the column-check level; this route
// additionally never accepts a client-supplied status field at all.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = submitPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }
  const d = parsed.data;

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // 04_AUTH_SECURITY_SPEC.md §1 / 12_TESTING_ACCEPTANCE_SPEC.md §2.9: an
  // unverified account must not be able to submit payment proof.
  if (!isEmailVerified(user)) {
    return NextResponse.json({ error: "email verification required" }, { status: 403 });
  }

  // The screenshot must be this user's own upload, already finalized, and
  // tagged for exactly this purpose — same "never trust a client-supplied
  // file id at face value" posture as fn_send_message's attachment check.
  // files_read RLS (uploaded_by = auth.uid()) makes this select itself the
  // ownership proof: a fileId belonging to someone else simply won't come back.
  const { data: file } = await supabase
    .from("files")
    .select("id, category, lifecycle_state")
    .eq("id", d.screenshotFileId)
    .maybeSingle();
  if (!file || file.category !== "payment_evidence" || file.lifecycle_state !== "active") {
    return NextResponse.json({ error: "screenshot must be an uploaded, completed payment_evidence file" }, { status: 422 });
  }

  // Insert via the USER-SCOPED client, not admin — payments_insert RLS
  // (fn_is_org_member(organization_id) and status = 'submitted') is exactly
  // the right check and needs no elevated privilege. Using admin here
  // previously bypassed it entirely: any authenticated user could submit a
  // payment against any organization by supplying an arbitrary
  // organizationId. Letting RLS enforce what it already exists to enforce
  // is the fix, per Invariant 0.
  const { data: payment, error } = await supabase
    .from("payments")
    .insert({
      organization_id: d.organizationId,
      amount: d.amount,
      currency: d.currency,
      method: d.method,
      status: "submitted",
      submitted_by: user.id,
    })
    .select("id")
    .single();

  if (error || !payment) {
    const notMember = error?.code === "42501" || error?.message?.toLowerCase().includes("row-level security");
    return NextResponse.json(
      { error: notMember ? "organization not found" : "could not submit payment" },
      { status: notMember ? 404 : 500 }
    );
  }

  const { error: proofError } = await supabase.from("payment_proofs").insert({
    payment_id: payment.id,
    screenshot_file_id: d.screenshotFileId,
    transaction_reference: d.transactionReference?.trim() ?? "",
    amount_claimed: d.amount,
    method: d.method,
    transaction_datetime: d.transactionDatetime ?? new Date().toISOString(),
  });
  if (proofError) {
    // The payment row already exists at this point — leaving it in place
    // (rather than trying to roll it back over two separate REST calls) is
    // still strictly safer than the alternative: it will simply sit
    // unverifiable in the team queue with no proof attached, which a human
    // reviewer will immediately notice and reject, rather than silently
    // losing the client's evidence upload.
    return NextResponse.json({ error: "could not record payment evidence" }, { status: 500 });
  }

  await writeAuditEvent({ actorId: user.id, action: "PAYMENT_SUBMITTED", entityType: "payments", entityId: payment.id });
  await notifyPaymentSubmitted(createAdminClient(), payment.id);
  return NextResponse.json({ status: "submitted", paymentId: payment.id }, { status: 201 });
}
