import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { refreshPublicTestimonials } from "@/server/testimonials/moderation";
import { testimonialIdSchema } from "@/validation/testimonials";

/**
 * The client withdraws consent. Immediate and needs no team action: fn_withdraw_testimonial clears consent AND makes it private in
 * one statement, and the public page is revalidated right away. A member of the submitting organization only.
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!testimonialIdSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });

  const admin = createAdminClient();
  const { data: changed, error } = await admin.rpc("fn_withdraw_testimonial", { p_actor: user.id, p_id: id });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only a member/i, status: 403, message: "forbidden" },
      { test: /testimonial not found/i, status: 404, message: "testimonial not found" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }
  if (changed === true) {
    await writeAuditEvent({ actorId: user.id, action: "TESTIMONIAL_CONSENT_WITHDRAWN", entityType: "testimonials", entityId: id });
    await refreshPublicTestimonials();
  }
  return NextResponse.json({ status: "withdrawn", changed: changed === true });
}
