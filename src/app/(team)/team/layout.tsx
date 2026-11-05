import { redirect } from "next/navigation";
import Link from "next/link";
import {
  LayoutDashboard, MessageSquare, Wallet, Users, UserSquare2, CheckSquare,
  FileText, ClipboardList, BarChart3, Images, Settings, FolderKanban, Bell, ShieldAlert, LifeBuoy,
} from "@/components/dashboard/nav-icons";
import { getUserContext } from "@/server/auth/user-context";
import { LegalGate } from "@/server/legal/LegalGate";
import { LogoutButton } from "@/components/dashboard/LogoutButton";
import { NotificationBell } from "@/components/dashboard/NotificationBell";
import { MobileTabBar } from "@/components/dashboard/MobileTabBar";
import { LogoLockup } from "@/components/brand/Logo";

// Every page in 00_MASTER_PLATFORM_SPEC.md §8.2 gets a sidebar link.
// Previously "Notifications" had a real, working page
// (app/(team)/team/notifications/page.tsx) with no nav entry anywhere —
// only reachable by typing the URL directly.
const NAV = [
  { href: "/team", label: "Overview", icon: LayoutDashboard },
  { href: "/team/requests", label: "Requests", icon: ClipboardList },
  { href: "/team/support", label: "Support", icon: LifeBuoy },
  { href: "/team/projects", label: "Projects", icon: FolderKanban },
  { href: "/team/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/team/clients", label: "Clients", icon: Users },
  { href: "/team/messages", label: "Messages", icon: MessageSquare },
  { href: "/team/payments", label: "Payments", icon: Wallet },
  { href: "/team/contracts", label: "Contracts", icon: FileText },
  { href: "/team/team", label: "Team", icon: UserSquare2 },
  { href: "/team/portfolio", label: "Portfolio", icon: Images },
  { href: "/team/reports", label: "Reports", icon: BarChart3 },
  { href: "/team/notifications", label: "Notifications", icon: Bell },
  { href: "/team/settings", label: "Settings", icon: Settings },
];

const MOBILE_PRIMARY = [
  { href: "/team", label: "Overview", icon: LayoutDashboard },
  { href: "/team/requests", label: "Requests", icon: ClipboardList },
  { href: "/team/messages", label: "Messages", icon: MessageSquare },
  { href: "/team/payments", label: "Payments", icon: Wallet },
];
const MOBILE_MORE = [
  { href: "/team/support", label: "Support", icon: LifeBuoy },
  { href: "/team/projects", label: "Projects", icon: FolderKanban },
  { href: "/team/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/team/clients", label: "Clients", icon: Users },
  { href: "/team/contracts", label: "Contracts", icon: FileText },
  { href: "/team/team", label: "Team", icon: UserSquare2 },
  { href: "/team/portfolio", label: "Portfolio", icon: Images },
  { href: "/team/reports", label: "Reports", icon: BarChart3 },
  { href: "/team/notifications", label: "Alerts", icon: Bell },
  { href: "/team/settings", label: "Settings", icon: Settings },
];

export default async function TeamDashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/team");
  // Master Spec §8.3: "Everything in §8.2, plus [owner-only pages]" — an
  // owner must be able to reach every team-dashboard page, not just the
  // owner-only extras under /owner/**. This used to force isOwner straight
  // to /owner, which made Requests/Clients/Contracts/Team/Portfolio/
  // Reports/team-Messages/team-Payments/team-Notifications unreachable to
  // the owner account entirely. RLS already permits an owner everywhere a
  // founder can go (fn_is_founder_or_owner()) — this is a UX routing fix,
  // not a new authorization boundary (Invariant 0: the gate already exists
  // server-side).
  if (!ctx.isTeam && !ctx.isOwner) redirect("/dashboard");

  return (
    <div className="flex min-h-dvh">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border-subtle bg-surface sm:flex dark:border-border-subtle-dark dark:bg-surface-dark">
        <Link href="/team" className="flex h-16 items-center gap-2 px-6" aria-label="Dalolx team">
          <LogoLockup className="h-6 w-auto" /> <span className="text-caption font-normal text-text-tertiary">Team</span>
        </Link>
        <nav className="flex flex-1 flex-col gap-1 px-3">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center gap-3 rounded-md px-3 py-2 text-body-sm font-medium text-text-secondary transition-colors hover:bg-background hover:text-text-primary dark:text-text-secondary-dark dark:hover:bg-surface-dark-raised dark:hover:text-text-primary-dark"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
          {ctx.isOwner && (
            <>
              <div className="my-2 border-t border-border-subtle dark:border-border-subtle-dark" />
              <Link
                href="/owner"
                className="flex items-center gap-3 rounded-md px-3 py-2 text-body-sm font-medium text-text-secondary transition-colors hover:bg-background hover:text-text-primary dark:text-text-secondary-dark dark:hover:bg-surface-dark-raised dark:hover:text-text-primary-dark"
              >
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                Owner tools
              </Link>
            </>
          )}
        </nav>
        <div className="border-t border-border-subtle p-3 dark:border-border-subtle-dark">
          <p className="truncate px-3 text-caption text-text-tertiary">{ctx.email}</p>
          <LogoutButton />
        </div>
      </aside>

      <div className="flex-1">
        <header className="flex h-16 items-center justify-between border-b border-border-subtle px-6 dark:border-border-subtle-dark">
          <span className="flex items-center gap-2 sm:hidden"><LogoLockup className="h-5 w-auto" title="Dalolx" /><span className="text-caption text-text-tertiary">Team</span></span>
          <span className="hidden sm:block" />
          <div className="flex items-center gap-2">
            <NotificationBell />
            <LogoutButton icon />
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-8 pb-24 sm:pb-8">{children}</main>
        <LegalGate userId={ctx.id} />
      </div>

      <MobileTabBar primary={MOBILE_PRIMARY} more={ctx.isOwner ? [...MOBILE_MORE, { href: "/owner", label: "Owner", icon: ShieldAlert }] : MOBILE_MORE} />
    </div>
  );
}

// Phase 9 (10_PUBLIC_SITE §1): authenticated and auth-flow surfaces are never indexable.
export const metadata = { robots: { index: false, follow: false } };
