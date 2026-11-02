import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { InviteMemberForm, MemberRoleSelect } from "./OrganizationMembers";
import { ORG_ROLE_LABEL, type OrgView } from "@/server/organizations/overview";

/** Who is in my organization, and (for an org admin) invite / change role. Authorization is enforced by the API + RLS; this only decides what to show. */
export function OrganizationMembersPanel({ organizations }: { organizations: OrgView[] }) {
  if (organizations.length === 0) return null;
  return (
    <>
      {organizations.map((org) => (
        <Card key={org.id} aria-labelledby={`org-${org.id}`}>
          <div className="flex items-center justify-between gap-2">
            <h2 id={`org-${org.id}`} className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">{org.name} — people</h2>
            <StatusBadge label={ORG_ROLE_LABEL[org.myRole] ?? org.myRole} tone="neutral" />
          </div>
          <ul className="mt-4 flex flex-col divide-y divide-border-subtle dark:divide-border-subtle-dark">
            {org.members.map((m) => (
              <li key={m.userId} className="flex items-center justify-between gap-3 py-2">
                <span className="text-body-sm text-text-primary dark:text-text-primary-dark">{m.name}</span>
                {org.canManage ? (
                  <MemberRoleSelect organizationId={org.id} memberId={m.userId} current={m.orgRole} name={m.name} />
                ) : (
                  <span className="text-body-sm text-text-secondary dark:text-text-secondary-dark">{ORG_ROLE_LABEL[m.orgRole] ?? m.orgRole}</span>
                )}
              </li>
            ))}
          </ul>
          {org.canManage && org.invitations.length > 0 && (
            <div className="mt-4">
              <h3 className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">Pending invitations</h3>
              <ul className="mt-2 flex flex-col gap-1" aria-label="Pending invitations">
                {org.invitations.map((i) => (
                  <li key={i.id} className="text-body-sm text-text-secondary dark:text-text-secondary-dark">
                    {i.email} · {ORG_ROLE_LABEL[i.orgRole] ?? i.orgRole} · expires {new Date(i.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {org.canManage ? (
            <div className="mt-5 border-t border-border-subtle pt-4 dark:border-border-subtle-dark"><InviteMemberForm organizationId={org.id} /></div>
          ) : (
            <p className="mt-4 text-caption text-text-secondary dark:text-text-secondary-dark">Only an organization admin can invite people or change roles.</p>
          )}
        </Card>
      ))}
    </>
  );
}
