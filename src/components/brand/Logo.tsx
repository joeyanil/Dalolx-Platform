import { useId } from "react";
import { cn } from "@/lib/cn";
import { LOCKUP_VIEWBOX_WIDTH, LOCKUP_WORD_OFFSET_X, MARK_ARMS, WORD_GLYPHS, WORD_VIEWBOX_WIDTH } from "./brand-paths";

/**
 * Dalolx logo components — built from the kit's exact vector paths (brand-paths.ts), never redrawn.
 *
 * COLOUR follows the kit's rules by CSS variables, so the same markup is correct on every surface:
 *   dark surfaces  -> full-colour gradient mark, ice letters           (--logo-stop-*, --logo-letter set in globals.css)
 *   pale surfaces  -> solid obsidian mark and letters ("black on pale backgrounds")
 * `tone` forces a variant when the surrounding surface is fixed regardless of theme (e.g. the always-dark hero).
 *
 * NO inline `style` attributes anywhere in this file: the site's CSP (style-src without 'unsafe-inline') ignores them, which would
 * silently strip the colours in production. Theme-driven colours come from CSS classes in globals.css (.logo-stop-N, .logo-letter);
 * forced tones use SVG presentation ATTRIBUTES (stopColor / fill), which the CSP allows.
 *
 * Server-renderable (no hooks beyond useId). Animated versions live in AnimatedLogoMark.tsx (client) and reuse these same paths.
 */
export type LogoTone = "auto" | "gradient" | "light" | "dark";

const STOP_OFFSETS = ["0%", "22%", "43%", "65%", "100%"] as const;
const FORCED: Record<Exclude<LogoTone, "auto">, { stops: string[]; letter: string }> = {
  gradient: { stops: ["#5CE3FC", "#5CE3FC", "#5A7BFF", "#7B4DFF", "#EE48BB"], letter: "#F4F7FC" },
  light: { stops: Array(5).fill("#F4F7FC"), letter: "#F4F7FC" },
  dark: { stops: Array(5).fill("#080A0F"), letter: "#080A0F" },
};

function Defs({ id, tone, x1, x2, units }: { id: string; tone: LogoTone; x1: number | string; x2: number | string; units: "userSpaceOnUse" | "objectBoundingBox" }) {
  return (
    <defs>
      <linearGradient id={id} gradientUnits={units} x1={x1} y1={units === "userSpaceOnUse" ? 50 : 0.5} x2={x2} y2={units === "userSpaceOnUse" ? 50 : 0.5}>
        {STOP_OFFSETS.map((offset, i) =>
          tone === "auto"
            ? <stop key={offset} offset={offset} className={`logo-stop-${i + 1}`} />
            : <stop key={offset} offset={offset} stopColor={FORCED[tone].stops[i]} />,
        )}
      </linearGradient>
    </defs>
  );
}

/** `auto` letters take their colour from the .logo-letter class (theme variable); forced tones set the fill attribute directly. */
const letterProps = (tone: LogoTone) => (tone === "auto" ? { className: "logo-letter" } : { fill: FORCED[tone].letter });

interface CommonProps {
  tone?: LogoTone;
  className?: string;
  /** Accessible name. Omit (decorative) when the logo sits next to the brand name as text. */
  title?: string;
}

function a11y(title: string | undefined) {
  return title ? { role: "img" as const, "aria-label": title } : { "aria-hidden": true as const, focusable: "false" as const };
}

/** The X symbol alone (favicon / avatar / app icon use). viewBox 0 0 100 100. */
export function LogoMark({ tone = "auto", className, title }: CommonProps) {
  const id = `lm${useId().replace(/\W/g, "")}`;
  return (
    <svg viewBox="0 0 100 100" className={cn("block", className)} {...a11y(title)} data-logo="mark">
      <Defs id={id} tone={tone} x1={18} x2={82} units="userSpaceOnUse" />
      <g fill={`url(#${id})`}>
        {MARK_ARMS.map((d, i) => <path key={i} d={d} data-arm={i} />)}
      </g>
    </svg>
  );
}

function Word({ gradientId, tone }: { gradientId: string; tone: LogoTone }) {
  return (
    <>
      {WORD_GLYPHS.map((g, i) => (
        <path key={i} d={g.d} transform={g.transform} fillRule="nonzero" {...(g.fill === "gradient" ? { fill: `url(#${gradientId})` } : letterProps(tone))} />
      ))}
    </>
  );
}

/** The lowercase "dalolx" wordmark alone. viewBox 0 0 310.3 100. */
export function LogoWordmark({ tone = "auto", className, title }: CommonProps) {
  const id = `lw${useId().replace(/\W/g, "")}`;
  return (
    <svg viewBox={`0 0 ${WORD_VIEWBOX_WIDTH} 100`} className={cn("block", className)} {...a11y(title)} data-logo="wordmark">
      <Defs id={id} tone={tone} x1={0} x2={1} units="objectBoundingBox" />
      <Word gradientId={id} tone={tone} />
    </svg>
  );
}

/** Primary horizontal lockup: symbol + wordmark. viewBox 0 0 427.3 100. Use this in navigation. */
export function LogoLockup({ tone = "auto", className, title = "Dalolx" }: CommonProps) {
  const base = `ll${useId().replace(/\W/g, "")}`;
  return (
    <svg viewBox={`0 0 ${LOCKUP_VIEWBOX_WIDTH} 100`} className={cn("block", className)} {...a11y(title)} data-logo="lockup">
      <Defs id={`${base}m`} tone={tone} x1={18} x2={82} units="userSpaceOnUse" />
      <Defs id={`${base}w`} tone={tone} x1={0} x2={1} units="objectBoundingBox" />
      <g fill={`url(#${base}m)`}>
        {MARK_ARMS.map((d, i) => <path key={i} d={d} data-arm={i} />)}
      </g>
      <g transform={`translate(${LOCKUP_WORD_OFFSET_X} 0)`}>
        <Word gradientId={`${base}w`} tone={tone} />
      </g>
    </svg>
  );
}
