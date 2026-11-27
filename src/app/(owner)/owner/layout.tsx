import { redirect } from "next/navigation";
import { getUserContext } from "@/server/auth/user-context";
import { DashboardShell } from "@/components/dashboard/shell/DashboardShell";

export default async function OwnerDashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/owner");
  // Mirrors fn_is_founder_or_owner() (0013): the RLS these pages read through already permits only this same set, so this is
  // a convenience (route to the right place), not a second authorization system to keep in sync by hand.
  const allowed = ctx.isOwner || ctx.roleKeys.includes("founder");
  if (!allowed) redirect(ctx.isTeam ? "/team" : "/dashboard");
  return (
    <DashboardShell area="owner" user={{ id: ctx.id, email: ctx.email, displayName: ctx.displayName }} isOwner>
      {children}
    </DashboardShell>
  );
}

// Phase 9 (10_PUBLIC_SITE §1): authenticated and auth-flow surfaces are never indexable.
export const metadata = { robots: { index: false, follow: false } };
