import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { isEmailVerified } from "@/server/auth/require-verified";
import { notifyProjectSubmitted } from "@/server/notifications/domain-events";
import { createAdditionalProjectSchema } from "@/validation/projects";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * POST /api/organizations/:id/projects — an already-onboarded client
 * requesting an additional project under their EXISTING organization.
 * Deliberately separate from POST /api/projects (the public, unauthenticated
 * cold-intake flow, which always creates a brand-new organization) — reusing
 * that route for a logged-in client would silently fork them into a second
 * org instead of adding to the one they're already a member of.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: organizationId } = await params;
  if (!paramsSchema.safeParse({ id: organizationId }).success) {
    return NextResponse.json({ error: "invalid organization id" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // 04_AUTH_SECURITY_SPEC.md §1 / 12_TESTING_ACCEPTANCE_SPEC.md §2.9: an
  // unverified account must not be able to submit a project request. Three
  // messaging routes already had this exact check; this route (and files/
  // upload-url, and payments) did not — found by reading the actual code
  // against the acceptance scenario's literal Given/When/Then, not assumed
  // present because "auth" is Phase 2's territory.
  if (!isEmailVerified(user)) {
    return NextResponse.json({ error: "email verification required" }, { status: 403 });
  }

  // organization_members RLS already scopes this to real members only —
  // a zero-row result means either the org doesn't exist or the caller
  // isn't in it, and both should look identical to the caller (404, not 403,
  // to avoid confirming which organization ids exist).
  const { data: membership } = await supabase
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", organizationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership) return NextResponse.json({ error: "organization not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const parsed = createAdditionalProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }
  const d = parsed.data;

  const admin = createAdminClient();
  const { data: project, error: projectError } = await admin
    .from("projects")
    .insert({
      organization_id: organizationId,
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
    reason: "existing-client dashboard request",
  });

  await writeAuditEvent({
    actorId: user.id,
    action: "PROJECT_REQUEST_SUBMITTED",
    entityType: "projects",
    entityId: project.id,
  });

  await notifyProjectSubmitted(admin, project.id);

  return NextResponse.json({ status: "submitted", projectId: project.id }, { status: 201 });
}
