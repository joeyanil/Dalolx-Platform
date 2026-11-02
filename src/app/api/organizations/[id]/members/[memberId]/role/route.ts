import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { writeAuditEvent } from "@/server/audit/log";
import { changeOrganizationMemberRoleSchema } from "@/validation/organizations";
import { z } from "zod";

const paramsSchema = z.object({ id: z.string().uuid(), memberId: z.string().uuid() });

// 03_API_CONTRACTS.md §2. Was an empty stub directory. Unlike the routes
// that call a SECURITY DEFINER function via the admin client, this one
// writes directly through the USER-SCOPED client on purpose:
// organization_members_role_update (migration 0031) is a real RLS UPDATE
// policy — org_admin-of-this-org or team — so letting RLS itself be the
// gate is both sufficient and the pattern this codebase's own retrospective
// (the project's "critical rules") prefers over an admin-client
// write with a hand-rolled ownership check, wherever RLS can carry it
// cleanly. `memberId` here is organization_members.user_id (the contract's
// own `:memberId` — organization_members has no separate surrogate id
// exposed in any existing route, so the member's user_id is what
// identifies them, consistent with how project_members is addressed
// elsewhere in this codebase).
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; memberId: string }> }) {
  const { id: organizationId, memberId } = await params;
  if (!paramsSchema.safeParse({ id: organizationId, memberId }).success) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = changeOrganizationMemberRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Existence/visibility check first, via the broader READ policy (any org
  // member or team — organization_members_read), so a 404 here means "this
  // member truly isn't visible to you" rather than conflating it with "you
  // can see them but can't edit them," which gets its own 403 below.
  const { data: target } = await supabase
    .from("organization_members")
    .select("user_id, org_role")
    .eq("organization_id", organizationId)
    .eq("user_id", memberId)
    .maybeSingle();
  if (!target) return NextResponse.json({ error: "member not found" }, { status: 404 });

  // The actual write, gated by organization_members_role_update — narrower
  // than the read policy above (org_admin-of-this-org or team only). A null
  // result here, with the row confirmed to exist above, means RLS blocked
  // the WRITE specifically: the caller can see this member but isn't
  // authorized to change their role.
  const { data: updated, error } = await supabase
    .from("organization_members")
    .update({ org_role: parsed.data.orgRole })
    .eq("organization_id", organizationId)
    .eq("user_id", memberId)
    .select("user_id, org_role")
    .maybeSingle();

  // Migration 0054: an organization must keep at least one org_admin (the only admin cannot demote themselves).
  if (error && /at least one org_admin/i.test(error.message)) {
    return NextResponse.json({ error: "an organization must keep at least one admin" }, { status: 409 });
  }
  if (error) return NextResponse.json({ error: "could not update member role" }, { status: 500 });
  if (!updated) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  await writeAuditEvent({
    actorId: user.id,
    action: "ORGANIZATION_MEMBER_ROLE_CHANGED",
    entityType: "organization_members",
    entityId: memberId,
    metadata: { organizationId, orgRole: parsed.data.orgRole, previousOrgRole: target.org_role },
  });

  return NextResponse.json({ status: "updated", orgRole: updated.org_role });
}
