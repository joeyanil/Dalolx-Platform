"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { NavPillGroup } from "./NavPillGroup";
import { PublicBottomNav } from "./PublicBottomNav";
import { getPrimaryNav } from "./nav";
import { ensureGsap, ScrollTrigger } from "@/lib/gsap";
import { GSAP_DURATION, GSAP_EASE } from "@/components/foundations/motion/motion";
import { LogoLockup } from "@/components/brand/Logo";
import { COPY } from "@/content/copy";

/**
 * The site's navigation, in two parts that share one list of pages:
 *  - a floating glass bar across the top (logo, pages, Sign in, Start a project). On a phone it shrinks to logo + Sign in;
 *  - on a phone only, a floating bar at the bottom with a sliding bubble (PublicBottomNav).
 * GSAP + ScrollTrigger tuck the top bar away while scrolling down and bring it back on any upward scroll or keyboard focus
 * (so a tabbing user never loses it). Reduced-motion: it simply stays put.
 * `hasWork` comes from the server: the Work page only earns a place once a client has agreed to show a project.
 */
export function PublicHeader({ hasWork = false }: { hasWork?: boolean }) {
  const headerRef = useRef<HTMLElement>(null);
  const items = getPrimaryNav(hasWork);

  useEffect(() => {
    const header = headerRef.current;
    if (!header || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const gsap = ensureGsap();
    const show = gsap.to(header, { yPercent: 0, duration: GSAP_DURATION.fast, ease: GSAP_EASE.out, paused: true });
    let hidden = false;
    const trigger = ScrollTrigger.create({
      start: 0,
      end: "max",
      onUpdate: (self) => {
        const y = self.scroll();
        if (self.direction === 1 && y > 240 && !hidden && !header.matches(":focus-within")) {
          hidden = true;
          gsap.to(header, { yPercent: -120, duration: GSAP_DURATION.base, ease: GSAP_EASE.inOut, overwrite: "auto" });
        } else if ((self.direction === -1 || y <= 240) && hidden) {
          hidden = false;
          show.invalidate().restart();
        }
      },
    });
    const onFocus = () => {
      if (hidden) {
        hidden = false;
        show.invalidate().restart();
      }
    };
    header.addEventListener("focusin", onFocus);
    return () => {
      trigger.kill();
      header.removeEventListener("focusin", onFocus);
      gsap.killTweensOf(header);
      gsap.set(header, { clearProps: "transform" });
    };
  }, []);

  const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pub-accent";

  return (
    <>
      <header ref={headerRef} className="pointer-events-none sticky top-0 z-40 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-4">
        <div className="pub-glass pub-ink pub-topbar pointer-events-auto mx-auto flex max-w-6xl items-center gap-3 rounded-full py-2 pl-4 pr-2 sm:pl-5">
          <Link href="/" className={`inline-flex min-h-[44px] items-center cursor-pointer rounded-full ${focusRing}`} aria-label="Dalolx home">
            <LogoLockup tone="light" className="text-2xl" />
          </Link>

          <nav aria-label="Primary" className="mx-auto hidden md:block">
            <NavPillGroup items={items} />
          </nav>

          <div className="ml-auto flex items-center gap-1.5 md:ml-0">
            <Link
              href="/login"
              className={`inline-flex min-h-[44px] cursor-pointer items-center rounded-full border border-pub-border-strong px-4 text-sm font-semibold text-pub-text transition-colors hover:border-pub-accent/60 md:border-transparent md:text-pub-text-2 md:hover:text-pub-text ${focusRing}`}
            >
              Sign in
            </Link>
            <Link
              href="/contact"
              className={`hidden min-h-[44px] cursor-pointer items-center rounded-full bg-pub-action px-5 text-sm font-semibold text-pub-on-action transition-colors hover:bg-pub-action-hover md:inline-flex ${focusRing}`}
            >
              {COPY.home.hero.primaryCta}
            </Link>
          </div>
        </div>
      </header>
      <PublicBottomNav items={items} />
    </>
  );
}
