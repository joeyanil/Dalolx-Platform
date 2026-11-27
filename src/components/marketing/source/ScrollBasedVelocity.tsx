/**
 * Scroll-velocity marquee, driven by the GSAP ticker. Two rows of repeated text drift sideways at a steady pace and speed up (and
 * reverse) with how fast and which way the page is being scrolled. The row wraps every 12.5% because the text repeats 8 times.
 * `aria-hidden`: the band repeats the text 16 times and would otherwise be read out 16 times. Reduced motion: the band holds still.
 *
 * USAGE: the service-name marquee between the hero and "What we do" (landing). Text comes from real `services` rows only.
 */
"use client";

import { useRef } from "react";
import { useIsoLayoutEffect } from "@/hooks/useMounted";
import { cn } from "@/lib/cn";
import { ensureGsap, whenMotionAllowed } from "@/lib/gsap";

interface ScrollBasedVelocityProps {
  text: string;
  default_velocity?: number;
  className?: string;
}

const wrap = (min: number, max: number, v: number) => {
  const range = max - min;
  return ((((v - min) % range) + range) % range) + min;
};

function ParallaxText({ children, baseVelocity, className }: { children: string; baseVelocity: number; className?: string }) {
  const row = useRef<HTMLDivElement>(null);

  useIsoLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const gsap = ensureGsap();
    gsap.set(el, { xPercent: -12.5 });
    return whenMotionAllowed(() => {
      let base = 0;
      let dir = 1;
      let smooth = 0;
      let lastY = window.scrollY;
      const tick = (_t: number, deltaMs: number) => {
        const dt = Math.max(deltaMs, 1) / 1000;
        const y = window.scrollY;
        const velocity = (y - lastY) / dt; // px per second, signed
        lastY = y;
        smooth += (velocity - smooth) * Math.min(1, dt * 8); // spring-like smoothing
        const factor = (smooth / 1000) * 5;
        if (factor < -0.01) dir = -1;
        else if (factor > 0.01) dir = 1;
        let moveBy = dir * baseVelocity * dt;
        moveBy += dir * moveBy * factor;
        base += moveBy;
        gsap.set(el, { xPercent: wrap(-12.5, 0, base) });
      };
      gsap.ticker.add(tick);
      return () => gsap.ticker.remove(tick);
    });
  }, [baseVelocity]);

  return (
    <div className="flex w-full flex-nowrap overflow-hidden whitespace-nowrap">
      <div ref={row} className={cn("flex whitespace-nowrap", className)}>
        {Array.from({ length: 8 }).map((_, i) => (
          <span key={i} className="mr-10 block">{children}</span>
        ))}
      </div>
    </div>
  );
}

export function ScrollBasedVelocity({ text, default_velocity = 5, className }: ScrollBasedVelocityProps) {
  return (
    <section className="relative w-full" aria-hidden="true">
      <ParallaxText baseVelocity={default_velocity} className={className}>{text}</ParallaxText>
      <ParallaxText baseVelocity={-default_velocity} className={className}>{text}</ParallaxText>
    </section>
  );
}
