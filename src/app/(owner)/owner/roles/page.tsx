import { createAdminClient } from "@/server/supabase/admin-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { SectionHeader } from "@/components/dashboard/ui/SectionHeader";
import { Card } from "@/components/foundations/Card";

// Read-only for now. Granting a role — especially a founder-tier one — goes
// through trg_founder_approval_required (0014's seed-data comment) and
// manage_founder_grants, which this pass didn't build a UI/route for; wiring
// that up needs its own careful pass (a mis-scoped grant/revoke UI is a
// worse outcome than no UI at all for something this sensitive), not
// something to rush alongside everything else in this session.
export default async function OwnerRolesPage() {
  const admin = createAdminClient();
  const [{ data: userRoles, error: rolesError }, { data: rolePermissions, error: permsError }] = await Promise.all([
    admin.from("user_roles").select("user_id, granted_at, roles(key, label), profiles(full_name, display_name)").order("granted_at"),
    admin.from("role_permissions").select("roles(key, label), permissions(key, description)"),
  ]);

  if (rolesError || permsError) throw new Error("Could not load roles.");

  const permissionsByRole = new Map<string, string[]>();
  for (const rp of rolePermissions ?? []) {
    const role = Array.isArray(rp.roles) ? rp.roles[0] : rp.roles;
    const permission = Array.isArray(rp.permissions) ? rp.permissions[0] : rp.permissions;
    if (!role || !permission) continue;
    const list = permissionsByRole.get(role.key) ?? [];
    list.push(permission.key);
    permissionsByRole.set(role.key, list);
  }

  const initials = (n: string) => ((n.split(/\s+/)[0]?.[0] ?? "") + (n.split(/\s+/)[1]?.[0] ?? "")).toUpperCase() || "?";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Roles" description="Who can do what. This page only shows it. To change someone's role, a founder does it from the Team page." />

      <section>
        <SectionHeader title="Permissions by role" hint="What each role is allowed to do" />
        <div className="clay-stagger grid gap-4 sm:grid-cols-2">
          {[...permissionsByRole.entries()].map(([roleKey, perms]) => (
            <Card key={roleKey}>
              <p className="mb-3 font-semibold text-dash-text">{roleKey.replace(/_/g, " ")}</p>
              <ul className="flex flex-wrap gap-1.5" aria-label={`Permissions of ${roleKey}`}>
                {perms.map((p) => <li key={p}><StatusBadge label={p.replace(/_/g, " ")} tone="neutral" /></li>)}
              </ul>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <SectionHeader title="Assignments" hint={`${(userRoles ?? []).length} role assignments`} />
        <ul className="clay divide-y divide-dash-line/60">
          {(userRoles ?? []).map((ur, i) => {
            const role = Array.isArray(ur.roles) ? ur.roles[0] : ur.roles;
            const profile = Array.isArray(ur.profiles) ? ur.profiles[0] : ur.profiles;
            const name = profile?.display_name || profile?.full_name || "Unnamed";
            return (
              <li key={`${ur.user_id}-${role?.key}-${i}`} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <span className="flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-dash-soft text-body-sm font-bold text-dash-text-2">{initials(name)}</span>
                  <span className="truncate text-body text-dash-text">{name}</span>
                </span>
                <StatusBadge label={role?.label ?? "Unknown"} tone="neutral" />
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
