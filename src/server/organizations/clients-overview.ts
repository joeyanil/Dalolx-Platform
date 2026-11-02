import type { SupabaseClient } from "@supabase/supabase-js";

export type AccountStatus = "active" | "suspended" | "deleted";

export interface ClientUserRow {
  userId: string;
  name: string;
  email: string | null;
  emailVerified: boolean;
  orgRole: string;
  status: AccountStatus;
  suspendedAt: string | null;
  reason: string | null;
  /** A team member who also sits in a client organization: shown, but never offered the client suspend button. */
  isTeam: boolean;
}
export interface ClientOrgRow { id: string; name: string; projectCount: number; users: ClientUserRow[] }

interface OrgIn { id: string; name: string; projects: unknown[] | null }
interface MemberIn { organization_id: string; user_id: string; org_role: string }
interface ProfileIn { id: string; full_name: string | null; display_name: string | null; suspended_at: string | null; suspension_reason: string | null; anonymized_at: string | null }

/** Pure: turns the raw rows into what the Clients screen renders (testable without a database). */
export function shapeClientOrganizations(
  orgs: OrgIn[], members: MemberIn[], profiles: ProfileIn[], emails: Record<string, { email: string | null; verified: boolean }>, teamIds: Set<string>,
): ClientOrgRow[] {
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  return orgs.map((org) => ({
    id: org.id,
    name: org.name,
    projectCount: org.projects?.length ?? 0,
    users: members
      .filter((m) => m.organization_id === org.id)
      .map((m): ClientUserRow => {
        const p = profileById.get(m.user_id);
        const status: AccountStatus = p?.anonymized_at ? "deleted" : p?.suspended_at ? "suspended" : "active";
        return {
          userId: m.user_id,
          name: p?.display_name || p?.full_name || "Unnamed",
          email: status === "deleted" ? null : emails[m.user_id]?.email ?? null,
          emailVerified: emails[m.user_id]?.verified ?? false,
          orgRole: m.org_role,
          status,
          suspendedAt: p?.suspended_at ?? null,
          reason: p?.suspension_reason ?? null,
          isTeam: teamIds.has(m.user_id),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

/** Loads with the admin client on purpose: the Clients screen is team-only (layout gate) and reads across organizations and auth emails. */
export async function loadClientOrganizations(admin: SupabaseClient): Promise<ClientOrgRow[]> {
  const { data: orgs, error } = await admin.from("organizations").select("id, name, projects(id)").eq("kind", "client").order("name");
  if (error) throw new Error("Could not load clients.");
  const orgIds = (orgs ?? []).map((o) => o.id as string);
  if (orgIds.length === 0) return [];

  const { data: members, error: membersError } = await admin.from("organization_members").select("organization_id, user_id, org_role").in("organization_id", orgIds);
  if (membersError) throw new Error("Could not load clients.");
  const userIds = [...new Set((members ?? []).map((m) => m.user_id as string))];

  const [{ data: profiles }, { data: roleRows }, authUsers] = await Promise.all([
    userIds.length ? admin.from("profiles").select("id, full_name, display_name, suspended_at, suspension_reason, anonymized_at").in("id", userIds) : Promise.resolve({ data: [] }),
    userIds.length ? admin.from("user_roles").select("user_id, roles(key)").in("user_id", userIds) : Promise.resolve({ data: [] }),
    Promise.all(userIds.map(async (id) => [id, (await admin.auth.admin.getUserById(id)).data.user] as const)),
  ]);

  const emails: Record<string, { email: string | null; verified: boolean }> = {};
  for (const [id, u] of authUsers) emails[id] = { email: u?.email ?? null, verified: Boolean(u?.email_confirmed_at) };
  const teamIds = new Set<string>();
  for (const r of (roleRows ?? []) as unknown as { user_id: string; roles: { key: string } | { key: string }[] | null }[]) {
    const role = Array.isArray(r.roles) ? r.roles[0] : r.roles;
    if (role && role.key !== "client") teamIds.add(r.user_id);
  }
  return shapeClientOrganizations((orgs ?? []) as unknown as OrgIn[], (members ?? []) as MemberIn[], (profiles ?? []) as ProfileIn[], emails, teamIds);
}
