import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { ProgressBar } from "./ProgressBar";

export interface ChecklistStep { label: string; hint: string; href: string; done: boolean; cta: string }

/** First-run guide: what to do, in order, with the next step highlighted. Disappears by itself once everything is done. */
export function ChecklistCard({ title, steps }: { title: string; steps: ChecklistStep[] }) {
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const nextIndex = steps.findIndex((s) => !s.done);
  return (
    <section aria-labelledby="checklist-title" className="clay p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="checklist-title" className="text-h4 font-semibold text-dash-text">{title}</h2>
        <p className="text-body-sm tabular-nums text-dash-text-2">{done} of {steps.length} done</p>
      </div>
      <ProgressBar value={(done / steps.length) * 100} label={`${title}: ${done} of ${steps.length} done`} className="mt-3" size="sm" />
      {done > 0 && (
        <p className="mt-4 flex items-center gap-2.5 text-body-sm text-dash-text-2">
          <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-dash-good text-dash-bg"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
          <span><span className="sr-only">Done: </span>{steps.filter((s) => s.done).map((s) => s.label).join(", ")}</span>
        </p>
      )}
      <ol className="mt-3 flex flex-col gap-2">
        {steps.map((s, i) => s.done ? null : (
          <li key={s.label} className={cn("flex items-center gap-3.5 rounded-2xl p-3", i === nextIndex ? "clay clay-soft" : "")}>
            <span
              aria-hidden="true"
              className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full text-body-sm font-bold", i === nextIndex ? "clay-accent" : "clay-well text-dash-text-3")}
            >
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-semibold text-dash-text">
                <span className="sr-only">{i === nextIndex ? "Next: " : "Later: "}</span>{s.label}
              </p>
              <p className="text-caption text-dash-text-2">{s.hint}</p>
            </div>
            {i === nextIndex && (
              <Link href={s.href} className="clay-accent clay-press inline-flex min-h-[44px] shrink-0 cursor-pointer items-center rounded-full px-5 text-body-sm font-semibold">{s.cta}</Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
