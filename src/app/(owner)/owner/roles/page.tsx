import { createAdminClient } from "@/server/supabase/admin-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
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

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Roles" description="Read-only view — role grants/revokes are handled outside the dashboard for now." />

      <div>
        <h2 className="mb-4 text-h4 font-medium text-text-primary dark:text-text-primary-dark">Permissions by role</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {[...permissionsByRole.entries()].map(([roleKey, perms]) => (
            <Card key={roleKey}>
              <p className="mb-2 font-medium text-text-primary dark:text-text-primary-dark">{roleKey}</p>
              <div className="flex flex-wrap gap-1.5">
                {perms.map((p) => <StatusBadge key={p} label={p} tone="neutral" />)}
              </div>
            </Card>
          ))}
        </div>
      </div>

      <div>
        <h2 className="mb-4 text-h4 font-medium text-text-primary dark:text-text-primary-dark">Assignments</h2>
        <div className="divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
          {(userRoles ?? []).map((ur, i) => {
            const role = Array.isArray(ur.roles) ? ur.roles[0] : ur.roles;
            const profile = Array.isArray(ur.profiles) ? ur.profiles[0] : ur.profiles;
            return (
              <div key={`${ur.user_id}-${role?.key}-${i}`} className="flex items-center justify-between py-3">
                <p className="text-body text-text-primary dark:text-text-primary-dark">{profile?.display_name || profile?.full_name || "Unnamed"}</p>
                <StatusBadge label={role?.label ?? "Unknown"} tone="neutral" />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
