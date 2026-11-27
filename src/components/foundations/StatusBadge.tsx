import { cn } from "@/lib/cn";

type Tone = "neutral" | "success" | "warning" | "error" | "info";

const TONE_CLASSES: Record<Tone, { chip: string; dot: string }> = {
  neutral: { chip: "bg-dash-soft text-dash-text-2", dot: "bg-dash-text-3" },
  success: { chip: "bg-dash-good/15 text-dash-good", dot: "bg-dash-good" },
  warning: { chip: "bg-dash-warn/15 text-dash-warn", dot: "bg-dash-warn" },
  error: { chip: "bg-dash-crit/15 text-dash-crit", dot: "bg-dash-crit" },
  info: { chip: "bg-dash-accent/15 text-dash-accent", dot: "bg-dash-accent" },
};

/**
 * A small status chip. It only shows the state it is given (never invents one). The dot is for looks; the words carry the
 * meaning, so it never relies on colour alone.
 */
export function StatusBadge({ label, tone = "neutral" }: { label: string; tone?: Tone }) {
  const t = TONE_CLASSES[tone];
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-caption font-semibold", t.chip)}>
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", t.dot)} />
      {label}
    </span>
  );
}
