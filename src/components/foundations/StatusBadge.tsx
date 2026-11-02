import { cn } from "@/lib/cn";

type Tone = "neutral" | "success" | "warning" | "error" | "info";

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-background text-text-secondary border-border-subtle dark:bg-surface-dark-raised dark:text-text-secondary-dark dark:border-border-subtle-dark",
  success: "bg-success/10 text-success border-success/20 dark:text-success-dark",
  warning: "bg-warning/10 text-warning border-warning/20 dark:text-warning-dark",
  error: "bg-error/10 text-error border-error/20 dark:text-error-dark",
  info: "bg-info/10 text-info border-info/20 dark:text-info-dark",
};

// Motion addendum §49: this component is a pure representation of
// server-authoritative status — it never invents a state, it renders
// whatever project_status (or equivalent) string it's given.
export function StatusBadge({ label, tone = "neutral" }: { label: string; tone?: Tone }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-caption font-medium", TONE_CLASSES[tone])}>
      {label}
    </span>
  );
}
