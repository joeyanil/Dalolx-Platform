import { SERVICE_STATUS_META, type ServiceStatus } from "@/lib/public-content";
import { cn } from "@/lib/cn";

/**
 * The three catalogue states must be visibly distinct WITHOUT relying on colour
 * (10_PUBLIC_SITE §3, WCAG 1.4.1): the label is text, and each state also has its
 * own marker shape — filled dot / ring / dashed border.
 */
export function ServiceStatusPill({ status, tone = "dark" }: { status: ServiceStatus; tone?: "dark" | "light" }) {
  const label = SERVICE_STATUS_META[status].label;
  const dark = tone === "dark";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
        status === "coming_soon" ? "border-dashed" : "border-solid",
        dark ? "border-white/25 text-[#9BEEFE]" : "border-pub-border-strong text-pub-accent-text",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-block h-2 w-2 rounded-full",
          status === "available" && (dark ? "bg-[#5CE3FC]" : "bg-pub-accent"),
          status === "company_capability" && cn("border-2 bg-transparent", dark ? "border-[#5CE3FC]" : "border-pub-accent"),
          status === "coming_soon" && (dark ? "bg-white/30" : "bg-pub-border-strong"),
        )}
      />
      {label}
    </span>
  );
}
