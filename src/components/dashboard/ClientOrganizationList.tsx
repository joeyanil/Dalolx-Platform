import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { ReinstateAccountButton, SuspendAccountButton } from "@/components/dashboard/AccountSuspensionControls";
import type { ClientOrgRow } from "@/server/organizations/clients-overview";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Server component. `canManage` (founder/owner) only decides whether the buttons are drawn; the API and the database refuse everyone else. */
export function ClientOrganizationList({ organizations, canManage }: { organizations: ClientOrgRow[]; canManage: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {organizations.map((org) => (
        <Card key={org.id}>
          <details>
            <summary className="cursor-pointer list-none">
              <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">{org.name}</p>
              <p className="mt-1 text-caption text-text-tertiary">
                {`${org.projectCount} project${org.projectCount === 1 ? "" : "s"} · ${org.users.length} user${org.users.length === 1 ? "" : "s"}`}
              </p>
            </summary>
            <ul className="mt-3 divide-y divide-border-subtle dark:divide-border-subtle-dark" aria-label={`Users of ${org.name}`}>
              {org.users.length === 0 && <li className="py-2 text-caption text-text-tertiary">No users.</li>}
              {org.users.map((u) => (
                <li key={u.userId} className="py-3" data-testid="client-user">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{u.name}</p>
                      <p className="truncate text-caption text-text-tertiary">{u.email ?? "—"} · {u.orgRole.replace("_", " ")}</p>
                      {u.status === "suspended" && u.suspendedAt && (
                        <p className="text-caption text-text-secondary dark:text-text-secondary-dark">
                          {`Suspended ${fmt(u.suspendedAt)}${u.reason ? `: ${u.reason}` : ""}`}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-shrink-0 flex-col items-end gap-1">
                      <StatusBadge label={u.status === "active" ? "Active" : u.status === "suspended" ? "Suspended" : "Deleted"} tone={u.status === "active" ? "success" : u.status === "suspended" ? "warning" : "neutral"} />
                      <StatusBadge label={u.emailVerified ? "Email verified" : "Email not verified"} tone={u.emailVerified ? "info" : "neutral"} />
                    </div>
                  </div>
                  {canManage && !u.isTeam && u.status !== "deleted" && (
                    <div className="mt-2">
                      {u.status === "suspended"
                        ? <ReinstateAccountButton userId={u.userId} name={u.name} kind="client" />
                        : <SuspendAccountButton userId={u.userId} name={u.name} kind="client" />}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </details>
        </Card>
      ))}
    </div>
  );
}
