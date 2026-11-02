import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { notifyTestimonialSubmitted } from "@/server/notifications/domain-events";
import { submitTestimonialSchema } from "@/validation/testimonials";

/**
 * A client member shares feedback on a completed project (Phase 13). Membership, project state, one-per-project and the text
 * limits are all enforced inside fn_submit_testimonial; `organization_id` comes from the project, never from the request.
 * Consent unticked is accepted: the team sees it privately and it can never be published (CHECK + fn_set_testimonial_visibility).
 */
export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = submitTestimonialSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "please check your feedback: 10–600 characters, and your name" }, { status: 400 });

  const admin = createAdminClient();
  const { data: id, error } = await admin.rpc("fn_submit_testimonial", {
    p_actor: user.id, p_project_id: parsed.data.projectId, p_quote: parsed.data.quote, p_author_name: parsed.data.authorName,
    p_author_title: parsed.data.authorTitle ?? null, p_consent: parsed.data.consent,
  });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only a member/i, status: 403, message: "forbidden" },
      { test: /project not found/i, status: 404, message: "project not found" },
      { test: /already submitted|duplicate key/i, status: 409, message: "feedback was already submitted for this project" },
      { test: /once the project is completed/i, status: 422, message: "feedback can be shared once the project is completed" },
      { test: /quote must|author name|author title/i, status: 422, message: "invalid feedback" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "TESTIMONIAL_SUBMITTED", entityType: "testimonials", entityId: id as string, metadata: { project_id: parsed.data.projectId, consent: parsed.data.consent } });
  await notifyTestimonialSubmitted(admin, id as string);
  return NextResponse.json({ id, status: "submitted" }, { status: 201 });
}
