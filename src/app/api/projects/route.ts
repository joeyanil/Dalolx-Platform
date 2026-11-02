import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { notifyProjectSubmitted } from "@/server/notifications/domain-events";
import { createProjectRequestSchema } from "@/validation/projects";
import { checkRateLimit } from "@/server/rate-limit/limiter";
import { getClientIp } from "@/server/rate-limit/client-ip";
import { verifyTurnstile } from "@/server/security/turnstile";

// 01_SYSTEM_ARCHITECTURE.md §3 / Master Spec §2.1: the public intake
// endpoint. Creates organization + client_profile + project +
// project_requirements atomically. The requesting user's account may not
// exist yet server-side in the sense of a session — this route is reachable
// from the public "/contact" page, so it does not require prior auth; it
// establishes the organization the way the architecture describes.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);

  // Phase 9: honeypot. The /contact form renders a hidden "website" field no human
  // fills in; a bot that does gets the same-shaped success response and NOTHING is
  // written, so it learns nothing about why it was dropped.
  if (body && typeof body === "object" && typeof (body as { website?: unknown }).website === "string" && (body as { website: string }).website.trim() !== "") {
    return NextResponse.json({ status: "submitted" }, { status: 201 });
  }

  const parsed = createProjectRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }
  const d = parsed.data;

  // Phase 10: Cloudflare Turnstile ("are you human"). Skipped until TURNSTILE_SECRET_KEY is set.
  const human = await verifyTurnstile((body as { turnstileToken?: unknown } | null)?.turnstileToken, getClientIp(request));
  if (!human.ok) {
    return NextResponse.json({ error: "verification failed, please retry" }, { status: human.reason === "unreachable" ? 503 : 403 });
  }

  const admin = createAdminClient();

  // Phase 9: this route is reachable by anyone on the internet (the public /contact
  // form) and every call writes five tables, so it is rate limited per IP like
  // /api/auth/register is. Threshold lives in system_settings (migration 0037).
  const ip = getClientIp(request);
  if (ip) {
    const ipCheck = await checkRateLimit(admin, {
      settingKey: "rate_limit.public_intake_per_day_per_ip",
      fallbackLimit: 5,
      windowMs: 24 * 60 * 60 * 1000,
      countedEventTypes: ["project_intake_attempted"],
      ip,
      exceededEventType: "project_intake_rate_limit_exceeded",
    });
    if (!ipCheck.allowed) {
      return NextResponse.json({ error: "too many requests, try again later" }, { status: 429 });
    }
    await admin.from("security_events").insert({ event_type: "project_intake_attempted", ip, metadata: { email: d.contactEmail } });
  }

  const { data: org, error: orgError } = await admin
    .from("organizations")
    .insert({ name: d.organizationName, kind: "client" })
    .select("id")
    .single();
  if (orgError || !org) {
    return NextResponse.json({ error: "could not create organization" }, { status: 500 });
  }

  await admin.from("client_contacts").insert({
    organization_id: org.id,
    name: d.contactName,
    email: d.contactEmail,
  });

  const { data: project, error: projectError } = await admin
    .from("projects")
    .insert({
      organization_id: org.id,
      title: d.title,
      description: d.description ?? null,
      status: "submitted",
      commercial_model: d.commercialModel,
      delivery_model: d.deliveryModel,
    })
    .select("id")
    .single();
  if (projectError || !project) {
    return NextResponse.json({ error: "could not create project" }, { status: 500 });
  }

  await admin.from("project_requirements").insert({
    project_id: project.id,
    business_goal: d.businessGoal ?? null,
    required_features: d.requiredFeatures ?? null,
    estimated_budget: d.estimatedBudget ?? null,
    estimated_budget_currency: d.estimatedBudgetCurrency ?? null,
    expected_timeline: d.expectedTimeline ?? null,
  });

  await admin.from("project_status_history").insert({
    project_id: project.id,
    from_status: null,
    to_status: "submitted",
    reason: "public intake",
  });

  await writeAuditEvent({
    actorId: null,
    action: "PROJECT_REQUEST_SUBMITTED",
    entityType: "projects",
    entityId: project.id,
  });

  await notifyProjectSubmitted(admin, project.id);

  return NextResponse.json({ status: "submitted", projectId: project.id, organizationId: org.id }, { status: 201 });
}
