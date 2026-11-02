"use client";

import { useEffect, useId, useRef } from "react";
import { cn } from "@/lib/cn";
import { MARK_ARMS } from "./brand-paths";
import type { LogoTone } from "./Logo";

/**
 * The X mark with the arrival animation. Server-renders the FINAL mark (same markup as <LogoMark>) with `logo-intro-pending`, which
 * hides it until the intro starts — or until the 1.6 s CSS fail-safe fires (globals.css). Anime.js is imported on demand.
 *
 * The wrapper has a DEFINITE size supplied by the caller (see HeroLogoScene) — the svg fills it with h-full w-full. A percentage
 * height inside an auto-height inline box computed to 0×0 once and made the logo invisible in every non-3D state.
 */
const STOPS = ["#5CE3FC", "#5CE3FC", "#5A7BFF", "#7B4DFF", "#EE48BB"] as const;
const OFFSETS = ["0%", "22%", "43%", "65%", "100%"] as const;

export function AnimatedLogoMark({ className, title, tone = "gradient", hover = true }: { className?: string; title?: string; tone?: LogoTone; hover?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const gradientId = `alm${useId().replace(/\W/g, "")}`;

  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    import("./logo-motion")
      .then(async (m) => {
        if (cancelled) return;
        await m.playLogoIntro(svg);
        if (hover && !cancelled) cleanup = await m.attachLogoHover(svg);
      })
      .catch(() => svg.classList.remove("logo-intro-pending")); // never leave the logo hidden if the motion chunk fails
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [hover]);

  const a11y = title ? { role: "img" as const, "aria-label": title } : { "aria-hidden": true as const, focusable: "false" as const };
  const flat = tone === "light" ? "#F4F7FC" : tone === "dark" ? "#080A0F" : null;
  return (
    <svg ref={ref} viewBox="0 0 100 100" className={cn("logo-intro-pending block h-full w-full overflow-visible", className)} data-logo="mark-animated" {...a11y}>
      <defs>
        <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={18} y1={50} x2={82} y2={50}>
          {OFFSETS.map((offset, i) => <stop key={offset} offset={offset} stopColor={flat ?? STOPS[i]} />)}
        </linearGradient>
      </defs>
      <g fill={`url(#${gradientId})`}>
        {MARK_ARMS.map((d, i) => <path key={i} d={d} data-arm={i} />)}
      </g>
    </svg>
  );
}
