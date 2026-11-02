import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { allocatePaymentSchema } from "@/validation/payments";

// trg_prevent_overallocation (migration 0017) is the real guard here — this
// route is a thin insert, the DB trigger is what actually enforces the
// property, per this task's own "prove it at the layer that matters" rule.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = allocatePaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canManage } = await supabase.rpc("fn_has_permission", { p_key: "verify_payments" });
  if (!canManage) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const admin = createAdminClient();
  const { data: allocation, error } = await admin
    .from("payment_allocations")
    .insert({
      payment_id: parsed.data.paymentId,
      invoice_id: parsed.data.invoiceId ?? null,
      milestone_id: parsed.data.milestoneId ?? null,
      amount: parsed.data.amount,
    })
    .select("id")
    .single();

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /would push payment/i, status: 422, message: "this allocation would exceed the payment's own amount" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({
    actorId: user.id,
    action: "PAYMENT_ALLOCATED",
    entityType: "payment_allocations",
    entityId: allocation?.id,
  });

  return NextResponse.json({ status: "allocated" }, { status: 201 });
}
