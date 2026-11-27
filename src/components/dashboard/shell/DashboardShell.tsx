import Link from "next/link";
import { cookies } from "next/headers";
import { Plus } from "lucide-react";
import { LogoLockup } from "@/components/brand/Logo";
import { LegalGate } from "@/server/legal/LegalGate";
import { cn } from "@/lib/cn";
import { LogoutButton } from "../LogoutButton";
import { NotificationBell } from "../NotificationBell";
import { HelpDrawer } from "./HelpDrawer";
import { QuickJump } from "./QuickJump";
import { jumpEntriesFromGroups } from "./quick-jump-search";
import { ShellBottomNav } from "./ShellBottomNav";
import { ShellSidebar } from "./ShellSidebar";
import { ThemeSync, ThemeToggle } from "./ThemeToggle";
import { getAreaNav, type Area } from "./nav-config";

function initials(name: string): string {
  const parts = name.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/**
 * The frame around every signed-in page (client, team, owner): side navigation, a top bar, the phone bottom bar, the
 * light/dark theme and the legal-acceptance gate. Each area's layout checks who may be here, then hands the person to this.
 * The theme comes from a cookie so the first paint is already right.
 */
export async function DashboardShell({
  area, user, isOwner = false, maxWidth = "max-w-6xl", children,
}: {
  area: Area;
  user: { id: string; email: string; displayName: string };
  isOwner?: boolean;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  const nav = getAreaNav(area, { isOwner });
  const theme = (await cookies()).get("dalolx-theme")?.value === "light" ? "light" : "dark";
  const topAction =
    area === "client" ? { href: "/dashboard/projects/new", label: "New request" }
    : area === "team" ? { href: "/team/tasks", label: "New task" }
    : { href: "/owner/services", label: "Add service" };

  return (
    <div className={cn("dash min-h-dvh bg-dash-bg text-dash-text", theme === "dark" && "dark")}>
      <ThemeSync dark={theme === "dark"} />
      <div className="flex min-h-dvh">
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-dash-line/70 sm:flex">
          <Link href={nav.home} className="flex h-16 items-center gap-2.5 px-6" aria-label={`Dalolx ${nav.title}`}>
            <LogoLockup tone={theme === "dark" ? "light" : "dark"} className="text-xl" />
          </Link>
          <p className="px-6 pb-3 text-caption font-semibold text-dash-text-3">{nav.title}</p>
          <ShellSidebar groups={nav.groups} home={nav.home} />
          <div className="m-3 flex items-center gap-3 rounded-[22px] p-2.5 clay clay-soft">
            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-dash-accent text-body-sm font-bold text-dash-accent-ink">{initials(user.displayName)}</span>
            <span className="min-w-0">
              <span className="block truncate text-body-sm font-semibold text-dash-text">{user.displayName}</span>
              <span className="block truncate text-caption text-dash-text-3">{user.email}</span>
            </span>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="dash-topbar sticky top-0 z-30 flex h-16 items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top,0px)] sm:px-8">
            <Link href={nav.home} className="sm:hidden" aria-label={`Dalolx ${nav.title}`}>
              <LogoLockup tone={theme === "dark" ? "light" : "dark"} className="text-xl" title="Dalolx" />
            </Link>
            <span className="hidden sm:block" />
            <div className="flex items-center gap-2.5">
              {topAction && (
                <Link href={topAction.href} className="clay-accent clay-press hidden min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-5 text-body-sm font-semibold sm:inline-flex">
                  <Plus className="h-4 w-4" aria-hidden="true" strokeWidth={2.5} />
                  {topAction.label}
                </Link>
              )}
              <QuickJump entries={jumpEntriesFromGroups(nav.groups)} />
              <HelpDrawer area={area} supportHref={area === "client" ? "/dashboard/support" : "/team/support"} />
              <ThemeToggle initial={theme} />
              <NotificationBell />
              <LogoutButton icon />
            </div>
          </header>
          <main className={cn("mx-auto w-full px-4 py-6 pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)] sm:px-8 sm:py-10 sm:pb-12", maxWidth)}>{children}</main>
          <LegalGate userId={user.id} />
        </div>
      </div>
      <ShellBottomNav primary={nav.mobilePrimary} more={nav.mobileMore} home={nav.home} />
    </div>
  );
}
