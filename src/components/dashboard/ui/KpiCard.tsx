import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CountUp } from "./CountUp";

/** One number that answers one question, optionally a link to the place where you act on it. */
export function KpiCard({
  label, value, hint, icon, href, tone = "default",
}: {
  label: string; value: ReactNode; hint?: string; icon?: ReactNode; href?: string; tone?: "default" | "attention";
}) {
  const body = (
    <div className={cn("clay flex h-full items-start gap-3.5 p-5", href && "clay-lift cursor-pointer", tone === "attention" && "ring-2 ring-dash-accent/50")}>
      {icon && <span aria-hidden="true" className="clay-well grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-dash-accent">{icon}</span>}
      <div className="min-w-0">
        <p className="text-body-sm text-dash-text-2">{label}</p>
        <p className="mt-0.5 text-h2 font-bold tabular-nums text-dash-text">{typeof value === "number" ? <CountUp value={value} /> : value}</p>
        {hint && <p className="mt-0.5 text-caption text-dash-text-3">{hint}</p>}
      </div>
    </div>
  );
  return href ? <Link href={href} className="block h-full rounded-[24px]">{body}</Link> : body;
}
