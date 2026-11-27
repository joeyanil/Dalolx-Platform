"use client";

import { useRef, type ReactNode } from "react";
import { useIsoLayoutEffect } from "@/hooks/useMounted";
import { ensureGsap, whenMotionAllowed } from "@/lib/gsap";

/**
 * A panel that starts tipped back and rises flat as you scroll it into view, scrubbed to the scroll position (so it reverses
 * when you scroll up). Transform and opacity only. Without scripts or with reduced motion the panel is simply there, flat.
 */
export function ScrollTilt({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const gsap = ensureGsap();
    let ctx: ReturnType<typeof gsap.context> | undefined;
    const stop = whenMotionAllowed(() => {
      ctx = gsap.context(() => {
        gsap.fromTo(el, { rotateX: 14, y: 56, scale: 0.94, opacity: 1, transformPerspective: 1200 }, {
          rotateX: 0, y: 0, scale: 1, opacity: 1, ease: "none",
          scrollTrigger: { trigger: el, start: "top 96%", end: "top 48%", scrub: 0.6 },
        });
      }, el);
      return () => ctx?.revert();
    });
    return () => { stop(); ctx?.revert(); };
  }, []);
  return <div ref={ref} className={className}>{children}</div>;
}
