"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FolderOpen, House, Layers, Mail, Users, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { activeNavIndex, type PrimaryNavId, type PrimaryNavItem } from "./nav";

const ICONS: Record<PrimaryNavId, LucideIcon> = {
  home: House,
  services: Layers,
  work: FolderOpen,
  about: Users,
  contact: Mail,
};

/**
 * Phone navigation: a floating glass bar with a bubble that rises under the page you are on.
 *
 * Adapted from the Kilinto reference. The position is carried by two attributes (`data-n` = how many tabs,
 * `data-i` = which one), which the stylesheet turns into the notch, the bubble and the label. That means:
 *  - no inline styles (the site's content policy forbids them),
 *  - the right tab is already lit in the server-rendered HTML, before any script runs,
 *  - the slide itself is plain CSS, so it stays smooth even while the page is busy.
 * Tapping a tab moves the bubble straight away instead of waiting for the new page to load.
 * Phones only (`md:hidden`); larger screens use the top bar.
 */
export function PublicBottomNav({ items }: { items: PrimaryNavItem[] }) {
  const pathname = usePathname();
  const [tapped, setTapped] = useState<string | null>(null);

  // The new page has arrived: the real address takes over from the optimistic tap.
  useEffect(() => setTapped(null), [pathname]);

  const routeIndex = activeNavIndex(items, pathname);
  const tappedIndex = tapped === null ? -1 : items.findIndex((item) => item.href === tapped);
  const lit = tappedIndex >= 0 ? tappedIndex : routeIndex;

  const onTap = (href: string) => {
    setTapped(href);
    // A small buzz on phones that support it, unless the person asked for less motion.
    if (typeof navigator.vibrate === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate(8);
  };

  return (
    <nav aria-label="Primary" className="pub-bnav md:hidden" data-n={items.length} data-i={lit < 0 ? "none" : lit}>
      <i className="pub-bnav-shadow" aria-hidden="true" />
      <i className="pub-bnav-bg pub-glass" aria-hidden="true" />
      <i className="pub-bnav-dot" aria-hidden="true" />
      <ul className="pub-bnav-list">
        {items.map((item, i) => {
          const Icon = ICONS[item.id];
          return (
            <li key={item.id}>
              <Link
                href={item.href}
                className="pub-bnav-item"
                data-on={i === lit ? "true" : undefined}
                aria-current={i === routeIndex ? "page" : undefined}
                onClick={() => onTap(item.href)}
              >
                <Icon className="pub-bnav-icon" aria-hidden="true" strokeWidth={2} />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
