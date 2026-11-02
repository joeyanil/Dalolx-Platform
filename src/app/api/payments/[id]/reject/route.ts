import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyPaymentRejected } from "@/server/notifications/domain-events";
import { toSafeApiError } from "@/lib/safe-api-error";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });
const bodySchema = z.object({ reason: z.string().min(1) });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: canVerify } = await supabase.rpc("fn_has_permission", { p_key: "verify_payments" });
  if (!canVerify) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const admin = createAdminClient();
  const { error } = await admin.rpc("fn_reject_payment", { p_payment_id: id, p_actor_id: user.id, p_reason: parsed.data.reason });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /not found/i, status: 404, message: "payment not found" },
      { test: /only a submitted payment/i, status: 422, message: "payment is not in a rejectable state" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "ADMIN_REJECTED_PAYMENT", entityType: "payments", entityId: id });
  await notifyPaymentRejected(admin, id, parsed.data.reason);
  return NextResponse.json({ status: "rejected" });
}
