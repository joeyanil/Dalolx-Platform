import { redirect } from "next/navigation";
import Link from "next/link";
import { LayoutDashboard, FolderKanban, MessageSquare, Folder, CreditCard, Bell, Settings, LifeBuoy } from "@/components/dashboard/nav-icons";
import { getUserContext } from "@/server/auth/user-context";
import { LegalGate } from "@/server/legal/LegalGate";
import { LogoutButton } from "@/components/dashboard/LogoutButton";
import { NotificationBell } from "@/components/dashboard/NotificationBell";
import { MobileTabBar } from "@/components/dashboard/MobileTabBar";
import { LogoLockup } from "@/components/brand/Logo";

// Full sidebar nav — every page in 00_MASTER_PLATFORM_SPEC.md §8.1 / the
// 09_DASHBOARD_UI_SPEC.md §2 route table gets a link (previously
// "Dashboard (home)" and "Projects" were conflated into one `/dashboard`
// entry with no way to reach a Notifications page at all from the sidebar).
const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/projects", label: "Projects", icon: FolderKanban },
  { href: "/dashboard/messages", label: "Messages", icon: MessageSquare },
  { href: "/dashboard/files", label: "Files", icon: Folder },
  { href: "/dashboard/payments", label: "Payments", icon: CreditCard },
  { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
  { href: "/dashboard/support", label: "Support", icon: LifeBuoy },
];

// 09_DASHBOARD_UI_SPEC.md §4's literal 5-item phone bottom-tab list
// (Dashboard, Projects, Messages, Notifications, Profile) — "Profile" is
// this app's merged Profile/Settings page (09 §2 resolves them to one
// route), so it's labeled "Settings" here to match the page it opens.
const MOBILE_PRIMARY = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/dashboard/projects", label: "Projects", icon: FolderKanban },
  { href: "/dashboard/messages", label: "Messages", icon: MessageSquare },
  { href: "/dashboard/notifications", label: "Alerts", icon: Bell },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];
const MOBILE_MORE = [
  { href: "/dashboard/files", label: "Files", icon: Folder },
  { href: "/dashboard/payments", label: "Payments", icon: CreditCard },
  { href: "/dashboard/support", label: "Support", icon: LifeBuoy },
];

export default async function ClientDashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/dashboard");
  if (ctx.isOwner) redirect("/owner");
  if (ctx.isTeam) redirect("/team");

  return (
    <div className="flex min-h-dvh">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border-subtle bg-surface sm:flex dark:border-border-subtle-dark dark:bg-surface-dark">
        <Link href="/dashboard" className="flex h-16 items-center px-6" aria-label="Dalolx dashboard">
          <LogoLockup className="h-6 w-auto" />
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
        </nav>
        <div className="border-t border-border-subtle p-3 dark:border-border-subtle-dark">
          <p className="truncate px-3 text-caption text-text-tertiary">{ctx.email}</p>
          <LogoutButton />
        </div>
      </aside>

      <div className="flex-1">
        <header className="flex h-16 items-center justify-between border-b border-border-subtle px-6 dark:border-border-subtle-dark">
          <span className="sm:hidden"><LogoLockup className="h-5 w-auto" title="Dalolx" /></span>
          <span className="hidden sm:block" />
          <div className="flex items-center gap-2">
            <NotificationBell />
            <LogoutButton icon />
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-6 py-8 pb-24 sm:pb-8">{children}</main>
        <LegalGate userId={ctx.id} />
      </div>

      <MobileTabBar primary={MOBILE_PRIMARY} more={MOBILE_MORE} />
    </div>
  );
}

// Phase 9 (10_PUBLIC_SITE §1): authenticated and auth-flow surfaces are never indexable.
export const metadata = { robots: { index: false, follow: false } };
