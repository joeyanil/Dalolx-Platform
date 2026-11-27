import { cn } from "@/lib/cn";

/**
 * A progress track. Drawn as SVG (the width is an attribute, not a style, so it passes the site's content policy).
 * Announced as a progress bar with its numbers; never colour alone.
 */
export function ProgressBar({ value, label, className, size = "md" }: { value: number; label: string; className?: string; size?: "sm" | "md" }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={cn("clay-well overflow-hidden rounded-full", size === "sm" ? "h-2" : "h-3", className)}
    >
      <svg viewBox="0 0 100 4" preserveAspectRatio="none" className="block h-full w-full" aria-hidden="true">
        <rect x="0" y="0" width={pct} height="4" className="bar-grow fill-dash-accent" />
      </svg>
    </div>
  );
}
