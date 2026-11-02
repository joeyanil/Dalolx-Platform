"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NavPillGroup } from "./NavPillGroup";
import { PUBLIC_NAV } from "./nav";
import { ensureGsap, ScrollTrigger } from "@/lib/gsap";
import { GSAP_DURATION, GSAP_EASE, GSAP_STAGGER } from "@/components/foundations/motion/motion";
import { LogoLockup } from "@/components/brand/Logo";
import { COPY } from "@/content/copy";

/**
 * Sticky dark header. GSAP+ScrollTrigger tucks it away while scrolling down and brings
 * it back on any upward scroll or keyboard focus (so a tabbing user never loses it).
 * Reduced-motion: it simply stays put. The mobile menu is a disclosure, not a modal.
 */
export function PublicHeader() {
  const pathname = usePathname();
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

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
          gsap.to(header, { yPercent: -100, duration: GSAP_DURATION.base, ease: GSAP_EASE.inOut, overwrite: "auto" });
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

  useEffect(() => {
    if (!open || !menuRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const gsap = ensureGsap();
    const items = menuRef.current.querySelectorAll("a");
    const tween = gsap.from(items, { opacity: 0, y: -10, duration: GSAP_DURATION.fast, stagger: GSAP_STAGGER.tight, ease: GSAP_EASE.out });
    return () => {
      tween.kill();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header ref={headerRef} className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0E17]/85 backdrop-blur-lg">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
        <Link href="/" className="cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5CE3FC]" aria-label="Dalolx home">
          <LogoLockup tone="gradient" className="h-7 w-auto" />
        </Link>

        <nav aria-label="Primary" className="hidden md:block">
          <NavPillGroup items={PUBLIC_NAV} />
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/contact"
            className="hidden min-h-[40px] cursor-pointer items-center rounded-full bg-[#5CE3FC] px-5 text-sm font-semibold text-[#0B0E17] transition-colors hover:bg-[#7FEBFD] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F7FC] sm:inline-flex"
          >
            {COPY.home.hero.primaryCta}
          </Link>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/15 text-[#F4F7FC] md:hidden"
          >
            {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <div id="mobile-nav" ref={menuRef} className="border-t border-white/10 bg-[#0B0E17] px-6 pb-6 pt-3 md:hidden">
          <nav aria-label="Mobile" className="flex flex-col">
            {[...PUBLIC_NAV, { href: "/contact", label: COPY.home.hero.primaryCta }].map((item, i, arr) => (
              <Link
                key={`${item.href}-${item.label}`}
                href={item.href}
                className={`flex min-h-[48px] cursor-pointer items-center border-b border-white/10 text-lg font-medium ${i === arr.length - 1 ? "text-[#5CE3FC]" : "text-[#F4F7FC]"} ${pathname.startsWith(item.href) && i < arr.length - 1 ? "text-[#9BEEFE]" : ""}`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
