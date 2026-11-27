import { redirect } from "next/navigation";
import { getUserContext } from "@/server/auth/user-context";
import { DashboardShell } from "@/components/dashboard/shell/DashboardShell";

export default async function ClientDashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/dashboard");
  if (ctx.isOwner) redirect("/owner");
  if (ctx.isTeam) redirect("/team");
  return (
    <DashboardShell area="client" user={{ id: ctx.id, email: ctx.email, displayName: ctx.displayName }} maxWidth="max-w-5xl">
      {children}
    </DashboardShell>
  );
}

// Phase 9 (10_PUBLIC_SITE §1): authenticated and auth-flow surfaces are never indexable.
export const metadata = { robots: { index: false, follow: false } };
