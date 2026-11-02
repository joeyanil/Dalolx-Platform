"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { COPY } from "@/content/copy";
import { LogoWordmark } from "@/components/brand/Logo";
import dynamic from "next/dynamic";
import { Typewriter } from "./source/Typewriter";
import { HeroLogoScene } from "./hero-scene/HeroLogoScene";

// The WebGL shader is the heaviest thing on the page and paints nothing the hero needs to be
// readable — load it after first paint; the section already has a brand-coloured CSS backdrop.
const SilkAurora = dynamic(() => import("./source/SilkAurora").then((m) => m.SilkAurora), { ssr: false });
import { MagneticLink } from "./MagneticLink";
import { useIsoLayoutEffect } from "@/hooks/useMounted";
import { ensureGsap, whenMotionAllowed } from "@/lib/gsap";
import { GSAP_DURATION, GSAP_EASE, GSAP_STAGGER } from "@/components/foundations/motion/motion";

/**
 * Landing hero.
 *  - SilkAurora (WebGL) = background, tinted with the brand cyan/violet. CSS fallback if WebGL fails.
 *  - The "dalolx" wordmark (kit vectors) is the h1; HeroLogoScene shows the X mark: animated SVG first, a three.js scene only on
 *    devices that earn it (see src/lib/motion/tier.ts). Two columns on lg; on mobile the mark comes first, compact.
 *  - Typewriter = cycles through REAL services (never invented capabilities).
 *  - GSAP: one intro timeline (mark rises out of blur, copy staggers in) + ONE scrubbed
 *    parallax on the aurora. Everything is visible without JS and under reduced motion.
 */
export function HeroSection({ serviceNames }: { serviceNames: string[] }) {
  const rootRef = useRef<HTMLElement>(null);
  const auroraRef = useRef<HTMLDivElement>(null);

  useIsoLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const gsap = ensureGsap();
    let ctx: ReturnType<typeof gsap.context> | undefined;
    const stop = whenMotionAllowed(() => {
      ctx = gsap.context(() => {
        const tl = gsap.timeline({ defaults: { ease: GSAP_EASE.out } });
        tl.from("[data-hero-mark]", { opacity: 0, scale: 0.88, y: 30, filter: "blur(14px)", duration: GSAP_DURATION.hero, ease: GSAP_EASE.emphasis })
          .from("[data-hero]", { opacity: 0, y: 26, duration: GSAP_DURATION.base, stagger: GSAP_STAGGER.base }, "-=0.9");

        if (auroraRef.current) {
          gsap.to(auroraRef.current, {
            yPercent: 16,
            ease: "none",
            scrollTrigger: { trigger: root, start: "top top", end: "bottom top", scrub: true },
          });
        }
      }, root);
      return () => ctx?.revert();
    });
    return () => {
      stop();
      ctx?.revert();
    };
  }, []);

  return (
    <section ref={rootRef} className="relative isolate overflow-hidden bg-[#080A0F] text-[#F4F7FC]">
      <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[radial-gradient(ellipse_at_72%_30%,rgba(92,227,252,0.2),transparent_45%),radial-gradient(ellipse_at_18%_78%,rgba(90,123,255,0.14),transparent_42%)]" />
      <div ref={auroraRef} className="absolute inset-x-0 -top-[8%] bottom-0 -z-10 will-change-transform">
        <SilkAurora className="absolute inset-0 !min-h-0" />
      </div>
      <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-[#080A0F] to-transparent" aria-hidden="true" />
      {/* Scrim between the aurora and the copy. The aurora's bright cyan band measured ~2:1 contrast under the headline and body text
          (WCAG 1.4.3 needs 4.5:1). Flat on small screens (copy spans the width); a left-weighted fade on lg where the copy is the left
          column and the 3D mark on the right keeps the full-strength aurora behind it. Verified by tests/browser/hero-check.mjs. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-[5] bg-[#080A0F]/75 lg:bg-[linear-gradient(90deg,rgba(8,10,15,0.84)_0%,rgba(8,10,15,0.76)_46%,rgba(8,10,15,0)_82%)]"
      />

      <div className="relative mx-auto grid min-h-[calc(100svh-4rem)] max-w-6xl items-center gap-8 px-6 pb-20 pt-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-6 lg:pt-16">
        <div data-hero className="order-first mx-auto w-full max-w-[15rem] sm:max-w-[18rem] lg:order-last lg:max-w-none">
          <HeroLogoScene />
        </div>
        <div className="flex flex-col justify-center">
        <p data-hero className="text-xs font-semibold uppercase tracking-[0.28em] text-[#5CE3FC]">
          {COPY.home.hero.eyebrow}
        </p>

        <h1 data-hero-mark className="mt-5 leading-none">
          <LogoWordmark tone="gradient" title="Dalolx" className="h-[clamp(3.25rem,11vw,6.5rem)] w-auto" />
          <span className="sr-only">{COPY.home.hero.srSuffix}</span>
        </h1>

        <p data-hero className="mt-10 max-w-3xl text-2xl font-semibold leading-snug tracking-tight sm:text-4xl">
          {COPY.home.hero.statement}
        </p>

        {serviceNames.length > 0 && (
          <p data-hero className="mt-4 text-lg text-[#9BEEFE] sm:text-2xl">
            <Typewriter texts={serviceNames} baseText={COPY.home.hero.offerPrefix} delay={1.8} />
          </p>
        )}

        <p data-hero className="mt-6 max-w-xl text-base leading-relaxed text-[#AAB4CC]">
          {COPY.home.hero.support}
        </p>

        <div data-hero className="mt-9 flex flex-wrap items-center gap-4">
          <MagneticLink
            href="/contact"
            className="inline-flex min-h-[52px] cursor-pointer items-center rounded-full bg-[#5CE3FC] px-7 text-base font-semibold text-[#0B0E17] shadow-[0_8px_30px_rgba(92,227,252,0.28)] transition-colors hover:bg-[#7FEBFD] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F4F7FC]"
          >
            {COPY.home.hero.primaryCta}
          </MagneticLink>
          <Link
            href="/portfolio"
            className="inline-flex min-h-[52px] cursor-pointer items-center gap-1.5 rounded-full px-4 text-base font-medium text-[#F4F7FC] transition-colors hover:text-[#9BEEFE]"
          >
            {COPY.home.hero.secondaryCta} <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        </div>
      </div>
    </section>
  );
}
