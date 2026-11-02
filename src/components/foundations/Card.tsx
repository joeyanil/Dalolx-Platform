import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

// Motion addendum §25: cards do not float or bounce; hover is a subtle
// border/shadow change only, and internal (team/owner) surfaces should be
// even more restrained than the client dashboard.
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border-subtle bg-surface p-6",
        "dark:border-border-subtle-dark dark:bg-surface-dark",
        className
      )}
      {...props}
    />
  );
}
