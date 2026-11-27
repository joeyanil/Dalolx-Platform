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
        dark ? "border-white/25 text-[#FFC4B0]" : "border-pub-border-strong text-pub-accent-text",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-block h-2 w-2 rounded-full",
          status === "available" && (dark ? "bg-[#F26B45]" : "bg-pub-accent"),
          status === "company_capability" && cn("border-2 bg-transparent", dark ? "border-[#F26B45]" : "border-pub-accent"),
          status === "coming_soon" && (dark ? "bg-white/30" : "bg-pub-border-strong"),
        )}
      />
      {label}
    </span>
  );
}

/**
 * Just the marker shape, for places where the label is shown separately (e.g. a table column header).
 * Same three shapes as the pill, so the states stay distinguishable without colour.
 */
export function ServiceStatusMarker({ status, className }: { status: ServiceStatus; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block h-3 w-3 shrink-0 rounded-full",
        status === "available" && "bg-pub-accent",
        status === "company_capability" && "border-2 border-pub-accent bg-transparent",
        status === "coming_soon" && "border-2 border-dashed border-pub-text-3 bg-transparent",
        className,
      )}
    />
  );
}
