import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { ReinstateAccountButton, SuspendAccountButton } from "@/components/dashboard/AccountSuspensionControls";
import type { ClientOrgRow } from "@/server/organizations/clients-overview";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Server component. `canManage` (founder/owner) only decides whether the buttons are drawn; the API and the database refuse everyone else. */
export function ClientOrganizationList({ organizations, canManage }: { organizations: ClientOrgRow[]; canManage: boolean }) {
  return (
    <div className="clay-stagger grid items-start gap-4 sm:grid-cols-2">
      {organizations.map((org) => (
        <Card key={org.id} className="clay-lift">
          <details className="group">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-3">
              <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-dash-accent text-body font-bold text-dash-accent-ink">{org.name.trim().charAt(0).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-semibold text-dash-text">{org.name}</span>
                <span className="mt-0.5 block text-caption text-dash-text-3">{`${org.projectCount} ${org.projectCount === 1 ? "project" : "projects"}, ${org.users.length} ${org.users.length === 1 ? "person" : "people"}`}</span>
              </span>
              <span aria-hidden="true" className="clay-well grid h-8 w-8 shrink-0 place-items-center rounded-full text-dash-text-2 transition-transform duration-300 group-open:rotate-180">&#8964;</span>
            </summary>
            <ul className="mt-3 divide-y divide-dash-line/60" aria-label={`Users of ${org.name}`}>
              {org.users.length === 0 && <li className="py-2 text-caption text-dash-text-3">Nobody has joined this organization yet.</li>}
              {org.users.map((u) => (
                <li key={u.userId} className="py-3" data-testid="client-user">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-body-sm font-medium text-dash-text">{u.name}</p>
                      <p className="truncate text-caption text-dash-text-3">{u.email ?? "No email on file"}, {u.orgRole.replace("_", " ")}</p>
                      {u.status === "suspended" && u.suspendedAt && (
                        <p className="text-caption text-dash-text-2">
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
