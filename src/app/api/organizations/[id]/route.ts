import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { toSafeApiError } from "@/lib/safe-api-error";
import { updateOrganizationProfileSchema } from "@/validation/profile";

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * Edit a company profile: its org_admin, or a team member. The authorization lives in fn_update_organization_profile
 * (migration 0051), which takes the actor from THIS route's session; the route only validates and relays.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!paramsSchema.safeParse({ id }).success) return NextResponse.json({ error: "invalid organization id" }, { status: 400 });

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = updateOrganizationProfileSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid input" }, { status: 400 });
  const d = parsed.data;

  const { error } = await createAdminClient().rpc("fn_update_organization_profile", {
    p_actor_id: user.id, p_organization_id: id,
    p_name: d.name ?? null, p_country: d.country ?? null, p_currency: d.preferredCurrency ?? null, p_language: d.preferredLanguage ?? null,
  });
  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only an org_admin/i, status: 403, message: "forbidden" },
      { test: /not found/i, status: 404, message: "organization not found" },
      { test: /must be|too long|must look like/i, status: 422, message: "invalid company details" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({ actorId: user.id, action: "ORGANIZATION_PROFILE_UPDATED", entityType: "organizations", entityId: id, metadata: { fields: Object.keys(d) } });
  return NextResponse.json({ status: "saved" });
}
