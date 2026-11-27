import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { writeAuditEvent } from "@/server/audit/log";
import { isEmailVerified } from "@/server/auth/require-verified";

const bodySchema = z.object({ name: z.string().trim().min(1).max(200) });

/**
 * POST /api/organizations: a signed-in, email-verified person who registered themselves creates THEIR OWN client organization.
 *
 * Why this exists: POST /api/projects (public intake) creates an organization but links no user to it, and the team-invite flow
 * only reaches people who were invited. A visitor who simply registers therefore ended up with an account that had no
 * organization, so "New project" and "Payments" were dead ends ("contact support"). This closes that gap: one organization
 * per self-registered account, the person becomes its org_admin, and the existing /api/organizations/:id/projects route
 * takes over from there.
 *
 * Idempotent: if the account already belongs to an organization it returns that one and creates nothing.
 */
export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isEmailVerified(user)) return NextResponse.json({ error: "email verification required" }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid input" }, { status: 400 });

  const admin = createAdminClient();

  const { data: existing } = await admin.from("organization_members").select("organization_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (existing) return NextResponse.json({ organizationId: existing.organization_id, created: false }, { status: 200 });

  const { data: org, error: orgError } = await admin.from("organizations").insert({ name: parsed.data.name, kind: "client" }).select("id").single();
  if (orgError || !org) return NextResponse.json({ error: "could not create your account space" }, { status: 500 });

  const { error: memberError } = await admin.from("organization_members").insert({ organization_id: org.id, user_id: user.id, org_role: "org_admin" });
  if (memberError) {
    // Never leave an orphan organization nobody can reach.
    await admin.from("organizations").delete().eq("id", org.id);
    return NextResponse.json({ error: "could not create your account space" }, { status: 500 });
  }

  const { data: profile } = await admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  await admin.from("client_contacts").insert({ organization_id: org.id, name: profile?.full_name ?? parsed.data.name, email: user.email ?? "" });

  await writeAuditEvent({ actorId: user.id, action: "ORGANIZATION_CREATED_BY_MEMBER", entityType: "organizations", entityId: org.id });

  return NextResponse.json({ organizationId: org.id, created: true }, { status: 201 });
}
