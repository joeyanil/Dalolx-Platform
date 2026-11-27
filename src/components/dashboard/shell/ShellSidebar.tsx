"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { NAV_ICONS } from "./icons";
import { isNavActive, type NavGroup } from "./nav-config";

/** Desktop side navigation: groups of links, the current page raised like a pressed-out tile. */
export function ShellSidebar({ groups, home }: { groups: NavGroup[]; home: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 pb-4 pt-1">
      {groups.map((group, gi) => (
        <div key={group.label ?? gi}>
          {group.label && <p className="mb-1.5 px-3 text-caption font-semibold text-dash-text-3">{group.label}</p>}
          <ul className="flex flex-col gap-1">
            {group.items.map((item) => {
              const Icon = NAV_ICONS[item.icon];
              const active = isNavActive(pathname, item.href, home);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "dash-nav-item flex min-h-[44px] items-center gap-3 rounded-2xl px-3 text-body-sm font-medium",
                      active ? "text-dash-text" : "text-dash-text-2 hover:bg-dash-card/60 hover:text-dash-text",
                    )}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
