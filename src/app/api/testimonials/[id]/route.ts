import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { notifyTestimonialEdited } from "@/server/notifications/domain-events";
import { requireFounderOrOwner, refreshPublicTestimonials } from "@/server/testimonials/moderation";
import { editTestimonialSchema, testimonialIdSchema } from "@/validation/testimonials";

/**
 * Founder/owner edits the WORDING of a testimonial (typos, trimming). The client's original text is kept forever (`original_quote`,
 * guarded by a trigger); every edit is audited with before and after, and the client is told.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const denied = await requireFounderOrOwner(request, supabase, admin, user.id, "edit");
  if (denied) return denied;

  if (!testimonialIdSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const parsed = editTestimonialSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "the wording must be 10-600 characters" }, { status: 400 });

  const { data: before, error } = await admin.rpc("fn_edit_testimonial", { p_actor: user.id, p_id: id, p_quote: parsed.data.quote });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only a founder/i, status: 403, message: "forbidden" },
      { test: /testimonial not found/i, status: 404, message: "testimonial not found" },
      { test: /quote must/i, status: 422, message: "the wording must be 10-600 characters" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }
  if (before === null || before === undefined) return NextResponse.json({ status: "unchanged" });

  await writeAuditEvent({ actorId: user.id, action: "TESTIMONIAL_EDITED", entityType: "testimonials", entityId: id, metadata: { before, after: parsed.data.quote } });
  await notifyTestimonialEdited(admin, id);
  await refreshPublicTestimonials();
  return NextResponse.json({ status: "edited" });
}
