import { redirect } from "next/navigation";
import Link from "next/link";
import { LayoutGrid, ShieldAlert, ScrollText, Settings, KeyRound, DollarSign, FileEdit, Users2 } from "@/components/dashboard/nav-icons";
import { getUserContext } from "@/server/auth/user-context";
import { LegalGate } from "@/server/legal/LegalGate";
import { LogoutButton } from "@/components/dashboard/LogoutButton";
import { NotificationBell } from "@/components/dashboard/NotificationBell";
import { MobileTabBar } from "@/components/dashboard/MobileTabBar";
import { LogoLockup } from "@/components/brand/Logo";

// Master Spec §8.3's owner-only page set. "Financial reporting" and
// "Content management" were named in the spec but had no route or page at
// all (grep-confirmed against src/app/(owner) before this phase).
const NAV = [
  { href: "/owner", label: "Overview", icon: LayoutGrid },
  { href: "/owner/roles", label: "Roles", icon: KeyRound },
  { href: "/owner/security", label: "Security", icon: ShieldAlert },
  { href: "/owner/audit-logs", label: "Audit logs", icon: ScrollText },
  { href: "/owner/financial", label: "Financial", icon: DollarSign },
  { href: "/owner/content", label: "Content", icon: FileEdit },
  { href: "/owner/settings", label: "Settings", icon: Settings },
];

// 18_UI_SCREEN_SPEC.md §9: "functional but not optimized for frequent
// mobile use... acceptable, since it's a rare-access, high-stakes surface"
// — still needs *some* way to navigate at phone width, just not a polished
// one. All 7 owner pages fit directly with no overflow needed.
const MOBILE_PRIMARY = [
  { href: "/owner", label: "Overview", icon: LayoutGrid },
  { href: "/owner/roles", label: "Roles", icon: KeyRound },
  { href: "/owner/security", label: "Security", icon: ShieldAlert },
  { href: "/owner/audit-logs", label: "Audit", icon: ScrollText },
  { href: "/owner/settings", label: "Settings", icon: Settings },
];
const MOBILE_MORE = [
  { href: "/owner/financial", label: "Financial", icon: DollarSign },
  { href: "/owner/content", label: "Content", icon: FileEdit },
  { href: "/team", label: "Team dashboard", icon: Users2 },
];

export default async function OwnerDashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login?next=/owner");
  // Mirrors fn_is_founder_or_owner() (0013) — the RLS these pages read
  // through already only permits this same set, so this is a UX
  // convenience (route to the right place), not a second authorization
  // system to keep in sync by hand.
  const allowed = ctx.isOwner || ctx.roleKeys.includes("founder");
  if (!allowed) redirect(ctx.isTeam ? "/team" : "/dashboard");

  return (
    <div className="flex min-h-dvh">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border-subtle bg-surface sm:flex dark:border-border-subtle-dark dark:bg-surface-dark">
        <Link href="/owner" className="flex h-16 items-center gap-2 px-6" aria-label="Dalolx owner">
          <LogoLockup className="h-6 w-auto" /> <span className="text-caption font-normal text-text-tertiary">Owner</span>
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
          <div className="my-2 border-t border-border-subtle dark:border-border-subtle-dark" />
          <Link
            href="/team"
            className="flex items-center gap-3 rounded-md px-3 py-2 text-body-sm font-medium text-text-secondary transition-colors hover:bg-background hover:text-text-primary dark:text-text-secondary-dark dark:hover:bg-surface-dark-raised dark:hover:text-text-primary-dark"
          >
            <Users2 className="h-4 w-4" aria-hidden="true" />
            Team dashboard
          </Link>
        </nav>
        <div className="border-t border-border-subtle p-3 dark:border-border-subtle-dark">
          <p className="truncate px-3 text-caption text-text-tertiary">{ctx.email}</p>
          <LogoutButton />
        </div>
      </aside>

      <div className="flex-1">
        <header className="flex h-16 items-center justify-between border-b border-border-subtle px-6 dark:border-border-subtle-dark">
          <span className="flex items-center gap-2 sm:hidden"><LogoLockup className="h-5 w-auto" title="Dalolx" /><span className="text-caption text-text-tertiary">Owner</span></span>
          <span className="hidden sm:block" />
          <div className="flex items-center gap-2">
            <NotificationBell />
            <LogoutButton icon />
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-8 pb-24 sm:pb-8">{children}</main>
        <LegalGate userId={ctx.id} />
      </div>

      <MobileTabBar primary={MOBILE_PRIMARY} more={MOBILE_MORE} />
    </div>
  );
}

// Phase 9 (10_PUBLIC_SITE §1): authenticated and auth-flow surfaces are never indexable.
export const metadata = { robots: { index: false, follow: false } };
