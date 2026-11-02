"use client";

import { useRef, type ElementType, type ReactNode } from "react";
import { useIsoLayoutEffect } from "@/hooks/useMounted";
import { ensureGsap, ScrollTrigger, whenMotionAllowed } from "@/lib/gsap";
import { GSAP_DURATION, GSAP_EASE, GSAP_STAGGER } from "@/components/foundations/motion/motion";

/**
 * Scroll-triggered entrance. Content is fully visible in server HTML / no-JS /
 * reduced-motion (nothing is hidden by CSS); on the client GSAP animates FROM a
 * hidden state as the block scrolls in, once. Children marked `data-reveal` are
 * staggered; with none, the wrapper itself animates.
 * Cleanup kills only this instance's tweens and triggers (gsap.context).
 */
export function Reveal({
  as: Tag = "div",
  children,
  className,
  y = 28,
  stagger = GSAP_STAGGER.base,
  start = "top 86%",
}: {
  as?: ElementType;
  children: ReactNode;
  className?: string;
  y?: number;
  stagger?: number;
  start?: string;
}) {
  const ref = useRef<HTMLElement>(null);

  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const gsap = ensureGsap();
    let ctx: ReturnType<typeof gsap.context> | undefined;
    const stop = whenMotionAllowed(() => {
      ctx = gsap.context(() => {
        const targets = el.querySelectorAll("[data-reveal]");
        gsap.from(targets.length ? targets : el, {
          opacity: 0,
          y,
          duration: GSAP_DURATION.base,
          ease: GSAP_EASE.out,
          stagger: targets.length ? stagger : 0,
          scrollTrigger: { trigger: el, start, once: true },
        });
      }, el);
      return () => ctx?.revert();
    });
    return () => {
      stop();
      ctx?.revert();
    };
  }, [y, stagger, start]);

  return (
    <Tag ref={ref} className={className}>
      {children}
    </Tag>
  );
}

/** Refresh trigger positions once web fonts settle (layout shifts change start points). */
export function refreshScrollTriggersAfterFonts() {
  if (typeof document === "undefined") return;
  document.fonts?.ready.then(() => ScrollTrigger.refresh()).catch(() => undefined);
}
