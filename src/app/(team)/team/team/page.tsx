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

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Team" />

      {canManageTeam && (
        <Card>
          <h2 className="mb-3 text-h4 font-medium text-text-primary dark:text-text-primary-dark">Invite a team member</h2>
          <InviteTeamMemberForm />
        </Card>
      )}

      {teamMembers.length === 0 ? (
        <EmptyState icon={<Users className="h-6 w-6" />} title="No team members" description="Invite team members above to see them here." />
      ) : (
        <div className="divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
          {teamMembers.map((m) => {
            const role = Array.isArray(m.roles) ? m.roles[0] : m.roles;
            const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
            const name = profile?.display_name || profile?.full_name || "Unnamed";
            const isOwner = m.user_id === ownerId;
            const isSelf = m.user_id === user?.id;
            const suspended = Boolean(profile?.suspended_at);
            return (
              <div key={`${m.user_id}-${role?.key}`} className="flex items-center justify-between py-4">
                <div>
                  <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">{name}</p>
                  {isOwner && <p className="text-caption text-text-tertiary">Owner</p>}
                </div>
                <div className="flex items-center gap-3">
                  {suspended && <StatusBadge label="Suspended" tone="warning" />}
                  <StatusBadge label={role?.label ?? "Unknown role"} tone="neutral" />
                  {founderTier === true && !isOwner && !isSelf && (
                    suspended
                      ? <ReinstateAccountButton userId={m.user_id as string} name={name} kind="team" />
                      : <SuspendAccountButton userId={m.user_id as string} name={name} kind="team" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
