import { cn } from "@/lib/cn";

// Skeletons keep the geometry of what is loading and shimmer gently; reduced motion gets a still block (see globals.css).
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("dash-shimmer rounded-2xl bg-dash-line/60", className)} aria-hidden="true" />;
}
