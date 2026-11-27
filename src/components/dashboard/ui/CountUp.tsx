"use client";
import { useEffect, useRef } from "react";

/**
 * A number that counts up to its value the first time it scrolls into view. The final number is already in the markup,
 * so it reads correctly with scripts off, to screen readers and with reduced motion (which skips the count entirely).
 */
export function CountUp({ value, decimals = 0, prefix = "", suffix = "", className }: {
  value: number; decimals?: number; prefix?: string; suffix?: string; className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const fmt = (n: number) => `${prefix}${n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${suffix}`;

  useEffect(() => {
    const el = ref.current;
    if (!el || value === 0 || typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const run = () => {
      const start = performance.now();
      const dur = Math.min(1100, 500 + Math.abs(value) * 2);
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = fmt(value * eased);
        if (t < 1) raf = requestAnimationFrame(tick); else el.textContent = fmt(value);
      };
      el.textContent = fmt(0);
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); run(); }
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); el.textContent = fmt(value); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, decimals, prefix, suffix]);

  return <span ref={ref} className={className} suppressHydrationWarning>{fmt(value)}</span>;
}
