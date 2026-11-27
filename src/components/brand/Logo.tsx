import { cn } from "@/lib/cn";

/**
 * Dalolx logo: a small woven x. Two rounded strokes cross; the ember stroke passes under the ink one, which is what makes the mark
 * read as a crafted object and not just a cross. It stays legible down to 16px.
 *
 * Colour: `auto` follows the surface through CSS classes (.logo-ink / .logo-ember, see globals.css), `light` and `dark` force the
 * ink stroke for a fixed surface. Forced tones use SVG presentation ATTRIBUTES, never inline `style` (the CSP would strip it).
 * Server-renderable, no hooks.
 */
export type LogoTone = "auto" | "light" | "dark";

const FORCED = { light: { ink: "#F6F4EF", ember: "#F26B45" }, dark: { ink: "#16161A", ember: "#E25830" } } as const;

interface CommonProps {
  tone?: LogoTone;
  className?: string;
  /** Accessible name. Omit (decorative) when the mark sits next to the brand name as text. */
  title?: string;
}

function a11y(title: string | undefined) {
  return title ? { role: "img" as const, "aria-label": title } : { "aria-hidden": true as const, focusable: "false" as const };
}

/** The x alone: favicon, avatar, app icon, nav. viewBox 0 0 100 100. */
export function LogoMark({ tone = "auto", className, title }: CommonProps) {
  const ink = tone === "auto" ? { className: "logo-ink" } : { stroke: FORCED[tone].ink };
  const ember = tone === "auto" ? { className: "logo-ember" } : { stroke: FORCED[tone].ember };
  return (
    <svg viewBox="0 0 100 100" className={cn("block", className)} {...a11y(title)} data-logo="mark" fill="none" strokeLinecap="round" strokeWidth="19">
      <path d="M24 24 L76 76" {...ink} data-stroke="ink" />
      <path d="M76 24 L59 41 M41 59 L24 76" {...ember} data-stroke="ember" />
    </svg>
  );
}

/** The lowercase "dalolx" as plain text, so it always matches the page font. */
export function LogoWordmark({ tone = "auto", className }: Omit<CommonProps, "title">) {
  const color = tone === "light" ? "text-[#F6F4EF]" : tone === "dark" ? "text-[#16161A]" : "logo-word";
  return <span className={cn("font-extrabold lowercase tracking-[-0.03em]", color, className)} data-logo="wordmark">dalolx</span>;
}

/** Primary lockup: x mark + wordmark. Size it with a text-size class (text-xl, text-2xl); the mark follows the font size. */
export function LogoLockup({ tone = "auto", className, title = "Dalolx" }: CommonProps) {
  return (
    <span className={cn("inline-flex items-center gap-[0.4em] leading-none", className)} role="img" aria-label={title} data-logo="lockup">
      <LogoMark tone={tone} className="h-[1.2em] w-[1.2em]" />
      <LogoWordmark tone={tone} />
    </span>
  );
}
