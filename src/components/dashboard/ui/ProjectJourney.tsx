import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { PROJECT_STAGES, stageIndex } from "@/lib/project-status";

/** The five stages a project travels (Request → Quote → Contract → Build → Done), with where this one is. Words, shapes and position, not colour alone. */
export function ProjectJourney({ status, className }: { status: string; className?: string }) {
  const current = stageIndex(status);
  const cancelled = status === "cancelled";
  return (
    <ol className={cn("flex items-start", className)} aria-label="Project stages">
      {PROJECT_STAGES.map((stage, i) => {
        const done = !cancelled && current > i;
        const here = !cancelled && current === i;
        return (
          <li key={stage.key} className="relative flex flex-1 flex-col items-center text-center" aria-current={here ? "step" : undefined}>
            {i > 0 && <span aria-hidden="true" className={cn("absolute right-1/2 top-4 h-[3px] w-full -translate-y-1/2 rounded-full", done || here ? "bg-dash-accent" : "bg-dash-line")} />}
            <span
              aria-hidden="true"
              className={cn(
                "relative z-10 grid h-8 w-8 place-items-center rounded-full text-caption font-bold",
                done && "bg-dash-accent text-dash-accent-ink",
                here && "clay-accent",
                !done && !here && "clay-well text-dash-text-3",
              )}
            >
              {done ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cn("mt-2 text-caption", here ? "font-semibold text-dash-text" : "text-dash-text-3")}>
              {stage.label}
              <span className="sr-only">{done ? " (done)" : here ? " (current)" : " (later)"}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
