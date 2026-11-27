"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { COPY } from "@/content/copy";
import { Typewriter } from "./source/Typewriter";
import { MagneticLink } from "./MagneticLink";
import { ProductWindow } from "./ProductWindow";
import { ScrollTilt } from "./ScrollTilt";
import { useIsoLayoutEffect } from "@/hooks/useMounted";
import { ensureGsap, whenMotionAllowed } from "@/lib/gsap";
import { GSAP_DURATION, GSAP_EASE, GSAP_STAGGER } from "@/components/foundations/motion/motion";

/**
 * Landing hero, built like a product page: one clear sentence, two actions, and below them a working illustration of the project
 * page the client gets (ProductWindow, labelled "Example project"). The background is pure CSS (an ember glow and a faint grid), so
 * there is no WebGL to load and nothing to fail. The Typewriter cycles through REAL services only. GSAP: one intro timeline and
 * one scrubbed drift on the glow; ScrollTilt raises the window as it enters. Everything is visible without scripts.
 */
export function HeroSection({ serviceNames }: { serviceNames: string[] }) {
  const rootRef = useRef<HTMLElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  useIsoLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const gsap = ensureGsap();
    let ctx: ReturnType<typeof gsap.context> | undefined;
    const stop = whenMotionAllowed(() => {
      ctx = gsap.context(() => {
        gsap.timeline({ defaults: { ease: GSAP_EASE.out } }).from("[data-hero]", { opacity: 0, y: 28, duration: GSAP_DURATION.base, stagger: GSAP_STAGGER.base });
        if (glowRef.current) {
          gsap.to(glowRef.current, { yPercent: 18, ease: "none", scrollTrigger: { trigger: root, start: "top top", end: "bottom top", scrub: true } });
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
    <section ref={rootRef} className="pub-ink relative isolate overflow-hidden rounded-b-[32px] bg-[#0F0F12] text-[#F6F4EF] sm:rounded-b-[44px]">
      <div ref={glowRef} aria-hidden="true" className="absolute inset-x-0 -top-[10%] bottom-0 -z-20 will-change-transform bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(242,107,69,0.34),transparent_70%),radial-gradient(ellipse_40%_35%_at_85%_30%,rgba(245,166,35,0.12),transparent_70%),radial-gradient(ellipse_40%_35%_at_12%_40%,rgba(242,107,69,0.10),transparent_70%)]" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(rgba(246,244,239,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(246,244,239,0.04)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_20%,#000,transparent_75%)]" />

      <div className="relative mx-auto max-w-6xl px-6 pb-16 pt-14 sm:pt-20 lg:pb-24">
        <div className="mx-auto max-w-4xl text-center">
          <p data-hero className="mx-auto inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#FFC4B0]">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#F26B45] opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#F26B45]" />
            </span>
            {COPY.home.hero.eyebrow}
          </p>

          <h1 data-hero className="mt-6 text-[2.5rem] font-black leading-[1.04] tracking-[-0.035em] sm:text-6xl lg:text-7xl">
            We build the software your business <span className="bg-gradient-to-r from-[#F26B45] to-[#FFB36B] bg-clip-text text-transparent">runs on</span>, and we stay in the room while it ships.
          </h1>

          {serviceNames.length > 0 && (
            <p data-hero className="mt-6 text-lg text-[#FFC4B0] sm:text-2xl">
              <Typewriter texts={serviceNames} baseText={COPY.home.hero.offerPrefix} delay={1.8} />
            </p>
          )}

          <p data-hero className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[#B9B7B0] sm:text-lg">{COPY.home.hero.support}</p>

          <div data-hero className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <MagneticLink
              href="/contact"
              className="inline-flex min-h-[52px] cursor-pointer items-center rounded-full bg-[#F26B45] px-7 text-base font-semibold text-[#16161A] shadow-[0_8px_30px_rgba(242,107,69,0.3)] transition-colors hover:bg-[#F58463] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F6F4EF]"
            >
              {COPY.home.hero.primaryCta}
            </MagneticLink>
            <Link
              href="/portfolio"
              className="inline-flex min-h-[52px] cursor-pointer items-center gap-1.5 rounded-full border border-white/20 px-6 text-base font-medium text-[#F6F4EF] transition-[background-color,transform] duration-150 hover:bg-white/10 active:scale-95"
            >
              {COPY.home.hero.secondaryCta} <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div data-hero className="relative mx-auto mt-14 max-w-4xl sm:mt-20">
          <div aria-hidden="true" className="absolute -inset-x-6 -bottom-10 -top-6 -z-10 rounded-[40px] bg-[radial-gradient(ellipse_at_50%_0%,rgba(242,107,69,0.22),transparent_65%)] blur-2xl" />
          <ScrollTilt>
            <ProductWindow />
          </ScrollTilt>
          <p className="mt-4 text-center text-xs text-[#8C8A84]">This is what your project page looks like. Try the buttons.</p>
        </div>
      </div>
    </section>
  );
}
