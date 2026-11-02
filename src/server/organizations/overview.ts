import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";

export const ORG_ROLE_LABEL: Record<string, string> = {
  org_admin: "Admin",
  project_contact: "Project contact",
  billing_contact: "Billing contact",
  technical_contact: "Technical contact",
};

export interface OrgMemberView { userId: string; name: string; orgRole: string; isMe: boolean }
export interface OrgInvitationView { id: string; email: string; orgRole: string; expiresAt: string }
export interface OrgView { id: string; name: string; myRole: string; canManage: boolean; members: OrgMemberView[]; invitations: OrgInvitationView[] }

interface MembershipRow { organization_id: string; user_id: string; org_role: string; organizations: { name: string } | { name: string }[] | null }
interface ProfileRow { id: string; full_name: string | null; display_name: string | null }
interface InvitationRow { id: string; organization_id: string; email: string; org_role: string; expires_at: string; accepted_at: string | null }

const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v);

/**
 * Pure shaping of what the screen shows (testable without a database).
 *  - only organizations the viewer belongs to (the memberships query is RLS-scoped; this re-asserts it);
 *  - admins first, then by name, so the list is stable;
 *  - pending invitations (and so invitees' email addresses) are visible to org admins only;
 *  - expired and accepted invitations are not "pending".
 */
export function shapeOrganizations(args: { userId: string; memberships: MembershipRow[]; profiles: ProfileRow[]; invitations: InvitationRow[]; now: Date }): OrgView[] {
  const { userId, memberships, profiles, invitations, now } = args;
  const nameOf = new Map(profiles.map((p) => [p.id, p.display_name?.trim() || p.full_name?.trim() || "Team member"]));
  const myOrgIds = new Set(memberships.filter((m) => m.user_id === userId).map((m) => m.organization_id));
  const byOrg = new Map<string, MembershipRow[]>();
  for (const m of memberships) {
    if (!myOrgIds.has(m.organization_id)) continue;
    byOrg.set(m.organization_id, [...(byOrg.get(m.organization_id) ?? []), m]);
  }
  const views: OrgView[] = [];
  for (const [orgId, rows] of byOrg) {
    const mine = rows.find((r) => r.user_id === userId)!;
    const canManage = mine.org_role === "org_admin";
    const members = rows
      .map((r) => ({ userId: r.user_id, name: r.user_id === userId ? `${nameOf.get(r.user_id) ?? "You"} (you)` : nameOf.get(r.user_id) ?? "Team member", orgRole: r.org_role, isMe: r.user_id === userId }))
      .sort((a, b) => Number(b.orgRole === "org_admin") - Number(a.orgRole === "org_admin") || a.name.localeCompare(b.name));
    const pending = canManage
      ? invitations.filter((i) => i.organization_id === orgId && !i.accepted_at && new Date(i.expires_at) > now).map((i) => ({ id: i.id, email: i.email, orgRole: i.org_role, expiresAt: i.expires_at }))
      : [];
    views.push({ id: orgId, name: one(mine.organizations)?.name ?? "Your organization", myRole: mine.org_role, canManage, members, invitations: pending });
  }
  return views.sort((a, b) => a.name.localeCompare(b.name));
}

export async function loadOrganizationOverview(userId: string): Promise<OrgView[]> {
  const supabase = await createServerSupabaseClient();
  // RLS (organization_members_read) already limits this to organizations the viewer belongs to.
  const { data: memberships, error } = await supabase.from("organization_members").select("organization_id, user_id, org_role, organizations(name)");
  if (error) throw new Error("Could not load your organization.");
  const rows = (memberships ?? []) as unknown as MembershipRow[];
  if (rows.length === 0) return [];

  // Members cannot read each other's profile rows (profiles RLS is self/team/shared-conversation only), so names come from the
  // service role — but ONLY for user ids that the RLS-scoped query above already returned. Nothing else is requested.
  const admin = createAdminClient();
  const { data: profiles } = await admin.from("profiles").select("id, full_name, display_name").in("id", [...new Set(rows.map((r) => r.user_id))]);
  const { data: invitations } = await supabase
    .from("organization_invitations")
    .select("id, organization_id, email, org_role, expires_at, accepted_at")
    .is("accepted_at", null);
  return shapeOrganizations({ userId, memberships: rows, profiles: (profiles ?? []) as ProfileRow[], invitations: (invitations ?? []) as InvitationRow[], now: new Date() });
}
