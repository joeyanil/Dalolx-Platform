import { cn } from "@/lib/cn";

export interface PipelineSegment { key: string; label: string; count: number; tone: "info" | "warning" | "success" | "neutral" | "error" }

const FILL: Record<PipelineSegment["tone"], string> = {
  info: "fill-dash-accent", warning: "fill-dash-warn", success: "fill-dash-good", neutral: "fill-dash-text-3", error: "fill-dash-crit",
};
const DOT: Record<PipelineSegment["tone"], string> = {
  info: "bg-dash-accent", warning: "bg-dash-warn", success: "bg-dash-good", neutral: "bg-dash-text-3", error: "bg-dash-crit",
};

/** One bar showing how a set of things splits across stages, with a legend that carries the numbers (so it reads without colour). */
export function PipelineBar({ segments, label, className }: { segments: PipelineSegment[]; label: string; className?: string }) {
  const total = segments.reduce((n, s) => n + s.count, 0);
  let x = 0;
  return (
    <figure className={cn("m-0", className)}>
      <div className="clay-well overflow-hidden rounded-full p-1">
        <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="block h-4 w-full overflow-hidden rounded-full" role="img" aria-label={`${label}: ${segments.map((s) => `${s.count} ${s.label}`).join(", ")}`}>
          {total === 0 ? <rect x="0" y="0" width="100" height="6" className="fill-dash-line" /> : segments.map((s) => {
            const w = (s.count / total) * 100; const rect = <rect key={s.key} x={x} y="0" width={Math.max(w - 0.4, 0)} height="6" className={FILL[s.tone]} />; x += w; return s.count > 0 ? rect : null;
          })}
        </svg>
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
        {segments.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-2 text-caption text-dash-text-2">
            <span aria-hidden="true" className={cn("h-2.5 w-2.5 rounded-full", DOT[s.tone])} />
            {s.label} <strong className="tabular-nums text-dash-text">{s.count}</strong>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
