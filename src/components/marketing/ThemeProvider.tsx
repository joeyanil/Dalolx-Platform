import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Public-site shell. The public site is ALWAYS LIGHT paper with ink islands (owner decision, palette change): so
 * there is no theme switch, no stored preference and no device-following. (Previously a client component with light / dark / system
 * modes; removed with ThemeToggle.) Server component — nothing to hydrate. The .public-site class carries the paper --pub-* tokens
 * (globals.css); `.pub-ink` marks a dark island that flips them.
 */
export function PublicThemeShell({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("public-site bg-pub-bg text-pub-text", className)}>{children}</div>;
}
