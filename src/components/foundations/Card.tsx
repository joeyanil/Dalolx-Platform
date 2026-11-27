import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/** A raised clay panel. `interactive` makes the whole card a pressable surface (it lifts on hover, sinks when pressed). */
export function Card({ className, interactive, ...props }: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return <div className={cn("clay p-5 sm:p-6", interactive && "clay-lift cursor-pointer", className)} {...props} />;
}
