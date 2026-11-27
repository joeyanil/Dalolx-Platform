import { redirect } from "next/navigation";
import { getUserContext } from "@/server/auth/user-context";
import { DashboardShell } from "@/components/dashboard/shell/DashboardShell";

export default async function TeamDashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/team");
  // Master Spec §8.3: "Everything in §8.2, plus [owner-only pages]" — an owner must be able to reach every team page, not just
  // the owner-only extras under /owner/**. This is a UX routing rule, not a new authorization boundary: the gate already
  // exists server-side (Invariant 0, fn_is_founder_or_owner()).
  if (!ctx.isTeam && !ctx.isOwner) redirect("/dashboard");
  return (
    <DashboardShell area="team" user={{ id: ctx.id, email: ctx.email, displayName: ctx.displayName }} isOwner={ctx.isOwner}>
      {children}
    </DashboardShell>
  );
}

// Phase 9 (10_PUBLIC_SITE §1): authenticated and auth-flow surfaces are never indexable.
export const metadata = { robots: { index: false, follow: false } };
