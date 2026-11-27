import { createAdminClient } from "@/server/supabase/admin-client";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { Card } from "@/components/foundations/Card";
import { InviteTeamMemberForm } from "@/components/dashboard/InviteTeamMemberForm";
import { ReinstateAccountButton, SuspendAccountButton } from "@/components/dashboard/AccountSuspensionControls";
import { getCurrentOwnerUserId } from "@/server/auth/owner";
import { Users } from "lucide-react";
import { cn } from "@/lib/cn";

// Team roster reads across all users, which is broader than any single
// user's own profiles_self_read RLS grant (id = auth.uid() OR fn_is_team()
// OR fn_shares_conversation_with(id) — none of which is "every team
// member's row regardless of relationship"). The admin client is used here
// deliberately, the same way getUserContext() already does for role
// resolution; this page itself is only reachable through the (team)/team
// layout, which already gates on ctx.isTeam.
export default async function TeamRosterPage() {
  const supabase = await createServerSupabaseClient();
  const admin = createAdminClient();

  const [{ data: memberships, error: membershipsError }, { data: canManageTeam }, ownerId, { data: { user } }, { data: founderTier }] = await Promise.all([
    admin.from("user_roles").select("user_id, roles(key, label), profiles(full_name, display_name, suspended_at)").order("granted_at", { ascending: true }),
    supabase.rpc("fn_has_permission", { p_key: "manage_team" }),
    getCurrentOwnerUserId(),
    supabase.auth.getUser(),
    supabase.rpc("fn_is_founder_or_owner"),
  ]);

  if (membershipsError) throw new Error("Could not load the team.");

  const teamMembers = (memberships ?? []).filter((m) => {
    const role = Array.isArray(m.roles) ? m.roles[0] : m.roles;
    return role?.key !== "client";
  });

  const initials = (name: string) => {
    const parts = name.split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Team" description={teamMembers.length > 0 ? `${teamMembers.length} ${teamMembers.length === 1 ? "person" : "people"} with access to the team area.` : "Invite people to work with you."} />

      {canManageTeam && (
        <Card>
          <h2 className="text-h4 font-semibold text-dash-text">Invite a team member</h2>
          <p className="mb-3 mt-1 text-body-sm text-dash-text-2">They get an email with a link to set up their account. Pick their role carefully, it decides what they can see.</p>
          <InviteTeamMemberForm />
        </Card>
      )}

      {teamMembers.length === 0 ? (
        <EmptyState icon={<Users className="h-6 w-6" />} title="No team members yet" description={canManageTeam ? "Invite the first person above. They get an email, set a password and land in this area." : "Once a founder invites people, they are listed here with their roles."} />
      ) : (
        <ul className="clay clay-stagger divide-y divide-dash-line/60" aria-label="Team members">
          {teamMembers.map((m) => {
            const role = Array.isArray(m.roles) ? m.roles[0] : m.roles;
            const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
            const name = profile?.display_name || profile?.full_name || "Unnamed";
            const isOwner = m.user_id === ownerId;
            const isSelf = m.user_id === user?.id;
            const suspended = Boolean(profile?.suspended_at);
            return (
              <li key={`${m.user_id}-${role?.key}`} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-full text-body-sm font-bold", suspended ? "bg-dash-soft text-dash-text-3" : "bg-dash-accent text-dash-accent-ink")}>{initials(name)}</span>
                  <div className="min-w-0">
                    <p className="truncate text-body font-medium text-dash-text">
                      {name}
                      {isSelf && <span className="ml-1.5 text-body-sm font-normal text-dash-text-3">(you)</span>}
                    </p>
                    {isOwner && <p className="text-caption font-semibold text-dash-text-3">Owner</p>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
                  {suspended && <StatusBadge label="Suspended" tone="warning" />}
                  <StatusBadge label={role?.label ?? "Unknown role"} tone="neutral" />
                  {founderTier === true && !isOwner && !isSelf && (
                    suspended
                      ? <ReinstateAccountButton userId={m.user_id as string} name={name} kind="team" />
                      : <SuspendAccountButton userId={m.user_id as string} name={name} kind="team" />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
