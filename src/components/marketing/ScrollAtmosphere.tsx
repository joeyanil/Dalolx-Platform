"use client";

import { useEffect, useRef } from "react";
import { ensureGsap, ScrollTrigger, whenMotionAllowed } from "@/lib/gsap";

/**
 * The page's scroll mood. Two things, both driven by scroll position and both off for visitors who ask for reduced motion:
 *  1. A thin ember line at the very top that fills as you read down the page (a transform, not a width).
 *  2. The page background drifts between four paper tones as you pass sections marked `data-tone`: paper (neutral), blush (warm), sage
 *     (cool green) and sand (golden). They are all pale and close together, so the ink text keeps its contrast (checked in
 *     tests/unit/public/scroll-atmosphere.test.ts). Without scripts the page simply stays paper.
 * It changes one CSS variable (`--pub-bg`) on the public frame, so everything that uses the page background follows together.
 */
export const TONES = {
  paper: "236 234 229",
  blush: "243 230 223",
  sage: "229 235 227",
  sand: "240 232 218",
} as const;
export type Tone = keyof typeof TONES;

export function ScrollAtmosphere() {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const gsap = ensureGsap();
    const root = document.querySelector<HTMLElement>(".public-site");
    if (!root) return;
    const stop = whenMotionAllowed(() => {
      const ctx = gsap.context(() => {
        if (bar.current) {
          gsap.fromTo(bar.current, { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: 0.25 } });
        }
        document.querySelectorAll<HTMLElement>("[data-tone]").forEach((section) => {
          const tone = section.dataset.tone as Tone;
          const value = TONES[tone];
          if (!value) return;
          ScrollTrigger.create({
            trigger: section,
            start: "top 55%",
            end: "bottom 55%",
            onToggle: (self) => { if (self.isActive) gsap.to(root, { "--pub-bg": value, duration: 1.1, ease: "power2.out", overwrite: "auto" }); },
          });
        });
      });
      return () => { ctx.revert(); root.style.removeProperty("--pub-bg"); };
    });
    return () => { stop(); root.style.removeProperty("--pub-bg"); };
  }, []);

  return <div ref={bar} aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] origin-left scale-x-0 bg-gradient-to-r from-[#F26B45] via-[#F5A623] to-[#F5A623]" />;
}
