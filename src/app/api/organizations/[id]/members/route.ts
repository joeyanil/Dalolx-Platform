import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { isEmailVerified } from "@/server/auth/require-verified";
import { toSafeApiError } from "@/lib/safe-api-error";
import { inviteOrganizationMemberSchema } from "@/validation/organizations";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid() });

// 03_API_CONTRACTS.md §2 — "invites a co-worker into the same client org."
// Was an empty stub directory. All the actual authorization (org_admin of
// THIS org, or a team member) and creation logic lives in
// fn_create_organization_invitation (migration 0031) — this route stays
// thin and calls it via the admin client, since EXECUTE on that function is
// (correctly) revoked from authenticated/anon, same posture as every other
// SECURITY DEFINER mutation in this codebase per 0028.
//
// Deliberately gated on isEmailVerified even though 04_AUTH_SECURITY_SPEC.md
// §1 / 12 §2.9 only name project submission, file upload, and payment-proof
// submission explicitly: an unverified account managing another person's
// access to a client org is the same class of risk those three exist to
// prevent, so the same gate is applied here rather than leaving a fourth,
// unlisted hole next to three closed ones.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: organizationId } = await params;
  if (!paramsSchema.safeParse({ id: organizationId }).success) {
    return NextResponse.json({ error: "invalid organization id" }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = inviteOrganizationMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isEmailVerified(user)) {
    return NextResponse.json({ error: "email verification required" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data: invitationId, error } = await admin.rpc("fn_create_organization_invitation", {
    p_organization_id: organizationId,
    p_email: parsed.data.email,
    p_org_role: parsed.data.orgRole,
    p_invited_by: user.id,
  });

  if (error) {
    const safe = toSafeApiError(new Error(error.message), [
      { test: /only an org_admin/i, status: 403, message: "forbidden" },
      { test: /unknown org_role/i, status: 422, message: "unknown org_role" },
    ]);
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }

  await writeAuditEvent({
    actorId: user.id,
    action: "ORGANIZATION_MEMBER_INVITED",
    entityType: "organization_invitations",
    entityId: invitationId as string,
    metadata: { organizationId },
  });

  return NextResponse.json({ status: "sent", invitationId }, { status: 201 });
}
