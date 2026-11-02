"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useIsoLayoutEffect } from "@/hooks/useMounted";
import { ensureGsap, whenMotionAllowed } from "@/lib/gsap";
import { GSAP_DURATION, GSAP_EASE } from "@/components/foundations/motion/motion";
import type { NavItem } from "./nav";

/**
 * Dalolx take on the supplied "GradientButtonGroup" brief ("layered button group
 * navigation with animated active states"). The component body wasn't in the pack
 * (usage only), so this is built to that description: a layered pill with a gold
 * gradient indicator that GSAP slides between links, plus a softer hover ghost that
 * follows the pointer. The description's "theme-toggle underlay" is intentionally
 * omitted — the app has no dark-mode switch (tailwind darkMode:"class" is never set)
 * and inventing one is out of Phase 9 scope.
 *
 * Links are ordinary <Link>s, so navigation works with no JS; the indicators are
 * decoration added on top and never carry meaning (the active link also gets
 * aria-current and a text-colour change).
 * USAGE: primary public navigation (desktop). Phones use MobileNav.
 */

export function NavPillGroup({ items, className }: { items: NavItem[]; className?: string }) {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLSpanElement>(null);
  const ghostRef = useRef<HTMLSpanElement>(null);
  // Dark-on-gold text only once the gold indicator is really under the link;
  // server HTML / no-JS keeps the active link gold-on-charcoal (readable).
  const [indicatorReady, setIndicatorReady] = useState(false);

  const activeIndex = items.findIndex((item) => (item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)));

  useIsoLayoutEffect(() => {
    const root = rootRef.current;
    const active = activeRef.current;
    const ghost = ghostRef.current;
    if (!root || !active || !ghost) return;
    const gsap = ensureGsap();
    const links = Array.from(root.querySelectorAll<HTMLAnchorElement>("[data-nav-link]"));

    const place = (el: HTMLElement, target: HTMLElement | undefined, animate: boolean) => {
      if (!target) {
        gsap.to(el, { opacity: 0, duration: GSAP_DURATION.fast });
        return;
      }
      const props = { x: target.offsetLeft, width: target.offsetWidth, opacity: 1 };
      if (animate) gsap.to(el, { ...props, duration: GSAP_DURATION.base, ease: GSAP_EASE.emphasis, overwrite: "auto" });
      else gsap.set(el, props);
    };

    const revert = whenMotionAllowed(() => {
      place(active, links[activeIndex], false);
      gsap.set(ghost, { opacity: 0 });
      const enter = (i: number) => place(ghost, links[i], ghost.dataset.ready === "1");
      const leave = () => {
        gsap.to(ghost, { opacity: 0, duration: GSAP_DURATION.fast });
        ghost.dataset.ready = "0";
      };
      const cleanups = links.map((link, i) => {
        const onEnter = () => {
          enter(i);
          ghost.dataset.ready = "1";
        };
        link.addEventListener("pointerenter", onEnter);
        link.addEventListener("focus", onEnter);
        link.addEventListener("pointerleave", leave);
        link.addEventListener("blur", leave);
        return () => {
          link.removeEventListener("pointerenter", onEnter);
          link.removeEventListener("focus", onEnter);
          link.removeEventListener("pointerleave", leave);
          link.removeEventListener("blur", leave);
        };
      });
      return () => cleanups.forEach((fn) => fn());
    });

    // Reduced motion: no sliding — just park the indicator under the active link.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) place(active, links[activeIndex], false);

    const onResize = () => place(active, links[activeIndex], false);
    if (links[activeIndex]) {
      gsap.set(active, { x: links[activeIndex].offsetLeft, width: links[activeIndex].offsetWidth, opacity: 1 });
      setIndicatorReady(true);
    } else {
      setIndicatorReady(false);
    }
    window.addEventListener("resize", onResize);
    document.fonts?.ready.then(onResize).catch(() => undefined);
    return () => {
      window.removeEventListener("resize", onResize);
      revert();
    };
  }, [activeIndex]);

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#121726]/70 p-1 backdrop-blur-md",
        className,
      )}
    >
      {/* layer 1: hover ghost, layer 2: active gold indicator */}
      <span ref={ghostRef} aria-hidden="true" className="pointer-events-none absolute inset-y-1 left-0 rounded-full bg-white/10 opacity-0" />
      <span
        ref={activeRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-1 left-0 rounded-full bg-gradient-to-b from-[#9BEEFE] to-[#5A7BFF] opacity-0 shadow-[0_2px_14px_rgba(92,227,252,0.35)]"
      />
      {items.map((item, i) => (
        <Link
          key={item.href}
          href={item.href}
          data-nav-link
          aria-current={i === activeIndex ? "page" : undefined}
          className={cn(
            "relative z-10 inline-flex min-h-[40px] cursor-pointer items-center rounded-full px-4 text-sm font-medium transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5CE3FC]",
            i === activeIndex ? (indicatorReady ? "text-[#0B0E17]" : "text-[#9BEEFE]") : "text-[#C9D1E2] hover:text-white",
          )}
        >
          {item.label}
        </Link>
      ))}
    </div>
  );
}
