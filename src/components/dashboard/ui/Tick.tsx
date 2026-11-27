import { cn } from "@/lib/cn";

/** A small check mark that draws itself. Use it beside a "Saved" message so the moment is felt, not just read. */
export function Tick({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("dash-tick h-5 w-5", className)} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" className="dash-tick-ring" />
      <path d="M7.5 12.5l3 3 6-7" className="dash-tick-path" />
    </svg>
  );
}
