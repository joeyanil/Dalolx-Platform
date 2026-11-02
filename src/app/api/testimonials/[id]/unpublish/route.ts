import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { requireFounderOrOwner, refreshPublicTestimonials } from "@/server/testimonials/moderation";
import { testimonialIdSchema } from "@/validation/testimonials";

/** Founder/owner only. fn_set_testimonial_visibility refuses (422) a publish without the client's consent; the CHECK constraint backs it. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const denied = await requireFounderOrOwner(request, supabase, admin, user.id, "unpublish");
  if (denied) return denied;

  if (!testimonialIdSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });

  const { error } = await admin.rpc("fn_set_testimonial_visibility", { p_actor: user.id, p_id: id, p_visibility: "private" });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only a founder/i, status: 403, message: "forbidden" },
      { test: /testimonial not found/i, status: 404, message: "testimonial not found" },
      { test: /not given consent/i, status: 422, message: "the client has not agreed to publish this feedback" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "TESTIMONIAL_UNPUBLISHED", entityType: "testimonials", entityId: id });
  await refreshPublicTestimonials();
  return NextResponse.json({ status: "private" });
}
