"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MoreHorizontal, X } from "lucide-react";
import { cn } from "@/lib/cn";
import type { LucideIcon } from "lucide-react";

export interface TabItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

interface MobileTabBarProps {
  /** Primary items shown directly as tabs — 09_DASHBOARD_UI_SPEC.md §4 names
   *  exactly 5 for the client dashboard (Dashboard, Projects, Messages,
   *  Notifications, Profile); team/owner reuse the same component with a
   *  smaller primary set plus overflow, since neither surface has a named
   *  5-item list in the spec but still needs *some* phone-width nav rather
   *  than none. */
  primary: TabItem[];
  /** Everything else from the sidebar nav, reachable via a "More" sheet
   *  rather than left unreachable at phone width. Omit/empty when the
   *  primary list already covers every page (the client case). */
  more?: TabItem[];
}

function isActive(pathname: string, href: string) {
  if (href === "/dashboard" || href === "/team" || href === "/owner") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Persistent bottom tab bar for phone widths (<640px), per
 *  09_DASHBOARD_UI_SPEC.md §4 and 18_UI_SCREEN_SPEC.md §4's "bottom tab nav
 *  persistent" requirement — the sidebar in every dashboard layout is
 *  `hidden` below `sm:`, so without this, phone-width users have no way to
 *  navigate between sections at all once past the page they landed on. */
export function MobileTabBar({ primary, more = [] }: MobileTabBarProps) {
  const pathname = usePathname();
  const [sheetOpen, setSheetOpen] = useState(false);
  const showMoreTab = more.length > 0;

  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 flex pb-[env(safe-area-inset-bottom,0px)] border-t border-border-subtle bg-surface sm:hidden dark:border-border-subtle-dark dark:bg-surface-dark"
      >
        {primary.map((item) => {
          const Icon = item.icon;
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-2 text-caption font-medium",
                active ? "text-action-dark dark:text-action-dark" : "text-text-tertiary"
              )}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
        {showMoreTab && (
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={sheetOpen}
            className="flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-2 text-caption font-medium text-text-tertiary"
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            More
          </button>
        )}
      </nav>

      {sheetOpen && (
        <div className="fixed inset-0 z-40 sm:hidden" role="dialog" aria-modal="true" aria-label="More navigation">
          <div className="absolute inset-0 bg-text-primary/40" onClick={() => setSheetOpen(false)} />
          <div
            className="absolute inset-x-0 bottom-0 pb-[calc(env(safe-area-inset-bottom,0px)+8px)] rounded-t-xl border-t border-border-subtle bg-surface p-2 dark:border-border-subtle-dark dark:bg-surface-dark"
          >
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">More</span>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-md text-text-tertiary hover:bg-background dark:hover:bg-surface-dark-raised"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1 pb-2">
              {more.map((item) => {
                const Icon = item.icon;
                const active = isActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setSheetOpen(false)}
                    className={cn(
                      "flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-lg py-3 text-caption font-medium",
                      active
                        ? "bg-background text-action-dark dark:bg-surface-dark-raised dark:text-action-dark"
                        : "text-text-secondary dark:text-text-secondary-dark"
                    )}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
