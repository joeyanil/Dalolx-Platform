"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MoreHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { NAV_ICONS } from "./icons";
import { isNavActive, type NavEntry } from "./nav-config";

/**
 * Phone navigation for the signed-in areas: the same bubble bar as the public site, with a final "More" tab that opens a
 * sheet holding everything that does not fit. The bubble sits under the current page, or under "More" when the current page
 * is one of the pages inside it. Phones only; larger screens use the sidebar.
 */
export function ShellBottomNav({ primary, more, home }: { primary: NavEntry[]; more: NavEntry[]; home: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [tapped, setTapped] = useState<string | null>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const hasMore = more.length > 0;

  useEffect(() => { setTapped(null); setOpen(false); }, [pathname]);

  // Sheet: Escape closes it, focus moves in and comes back, and the page behind does not scroll.
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      moreButton.current?.focus();
    };
  }, [open]);

  const tabs = primary.length + (hasMore ? 1 : 0);
  const routePrimary = primary.findIndex((p) => isNavActive(pathname, p.href, home));
  const routeIndex = routePrimary >= 0 ? routePrimary : hasMore && more.some((m) => isNavActive(pathname, m.href, home)) ? primary.length : -1;
  const tappedIndex = tapped === null ? -1 : primary.findIndex((p) => p.href === tapped);
  const lit = open && hasMore ? primary.length : tappedIndex >= 0 ? tappedIndex : routeIndex;

  const buzz = () => {
    if (typeof navigator.vibrate === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate(8);
  };

  return (
    <>
      <nav aria-label="Primary" className="pub-bnav sm:hidden" data-n={tabs} data-i={lit < 0 ? "none" : lit}>
        <i className="pub-bnav-shadow" aria-hidden="true" />
        <i className="pub-bnav-bg pub-glass" aria-hidden="true" />
        <i className="pub-bnav-dot" aria-hidden="true" />
        <ul className="pub-bnav-list">
          {primary.map((item, i) => {
            const Icon = NAV_ICONS[item.icon];
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="pub-bnav-item"
                  data-on={i === lit ? "true" : undefined}
                  aria-current={i === routePrimary ? "page" : undefined}
                  onClick={() => { setTapped(item.href); buzz(); }}
                >
                  <Icon className="pub-bnav-icon" aria-hidden="true" strokeWidth={2} />
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
          {hasMore && (
            <li>
              <button
                ref={moreButton}
                type="button"
                className="pub-bnav-item"
                data-on={lit === primary.length ? "true" : undefined}
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => { setOpen(true); buzz(); }}
              >
                <MoreHorizontal className="pub-bnav-icon" aria-hidden="true" strokeWidth={2} />
                <span>More</span>
              </button>
            </li>
          )}
        </ul>
      </nav>

      {open && (
        <div className="fixed inset-0 z-[60] sm:hidden" role="dialog" aria-modal="true" aria-label="More pages">
          <button type="button" tabIndex={-1} aria-label="Close" className="absolute inset-0 h-full w-full cursor-default bg-black/50" onClick={() => setOpen(false)} />
          <div className="clay clay-rise absolute inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+96px)] p-4">
            <div className="flex items-center justify-between px-1 pb-3">
              <p className="text-body font-semibold text-dash-text">More</p>
              <button ref={closeButton} type="button" onClick={() => setOpen(false)} aria-label="Close" className="clay-press clay inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-dash-text-2">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <ul className="grid grid-cols-3 gap-2.5">
              {more.map((item) => {
                const Icon = NAV_ICONS[item.icon];
                const active = isNavActive(pathname, item.href, home);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "clay-press flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-[20px] px-1 py-3 text-caption font-semibold",
                        active ? "clay-accent" : "clay clay-soft text-dash-text-2",
                      )}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
