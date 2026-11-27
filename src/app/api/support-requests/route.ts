import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { checkRateLimit } from "@/server/rate-limit/limiter";
import { toSafeApiError } from "@/lib/safe-api-error";
import { notifySupportRequestSubmitted } from "@/server/notifications/domain-events";
import { submitSupportSchema } from "@/validation/support";

/**
 * A client member sends a support request (Phase 13). One message in, one team answer out — no thread.
 * The organization comes from the project (which the user must belong to) or from the user's own membership, never from the body.
 * At most 5 per user per 24 h (system_settings `rate_limit.support_requests_per_day_per_user`); only SUCCESSFUL submissions count.
 */
export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = submitSupportSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "please check your request: a subject (3-120 characters) and a message (10-2000)" }, { status: 400 });

  const admin = createAdminClient();
  const limit = await checkRateLimit(admin, {
    settingKey: "rate_limit.support_requests_per_day_per_user",
    fallbackLimit: 5,
    windowMs: 24 * 60 * 60 * 1000,
    countedEventTypes: ["support_request_submitted"],
    userId: user.id,
    exceededEventType: "support_request_rate_limit_exceeded",
  });
  if (!limit.allowed) {
    return NextResponse.json({ error: "You have sent several requests today. Please wait for our reply, or message your project team directly." }, { status: 429 });
  }

  const d = parsed.data;
  const { data: id, error } = await admin.rpc("fn_submit_support_request", {
    p_actor: user.id, p_category: d.category, p_subject: d.subject, p_body: d.body, p_project_id: d.projectId ?? null, p_follows_request_id: d.followsRequestId ?? null,
  });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only a member|does not belong to your organization/i, status: 403, message: "forbidden" },
      { test: /project not found/i, status: 404, message: "project not found" },
      { test: /choose the project/i, status: 422, message: "please choose the project this is about" },
      { test: /earlier request/i, status: 422, message: "the earlier request was not found" },
      { test: /category|subject must|message must/i, status: 422, message: "invalid request" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await admin.from("security_events").insert({ user_id: user.id, event_type: "support_request_submitted", metadata: { request_id: id } });
  await writeAuditEvent({ actorId: user.id, action: "SUPPORT_REQUEST_SUBMITTED", entityType: "support_requests", entityId: id as string, metadata: { category: d.category, project_id: d.projectId ?? null } });
  await notifySupportRequestSubmitted(admin, id as string);
  return NextResponse.json({ id, status: "open" }, { status: 201 });
}
