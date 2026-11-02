"use client";
import { usePrefersReducedMotion } from "./motion/reduced-motion";
import { cn } from "@/lib/cn";

// Motion addendum §13: skeletons preserve geometry and use a restrained
// pulse, never a bright/fast shimmer; reduced motion gets a static block.
export function Skeleton({ className }: { className?: string }) {
  const reduced = usePrefersReducedMotion();
  return (
    <div
      className={cn(
        "rounded-md bg-border-subtle dark:bg-border-subtle-dark",
        !reduced && "animate-pulse",
        className
      )}
      aria-hidden="true"
    />
  );
}
