import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Public-site shell. The public site is ALWAYS DARK (founder decision, Phase 12): the Dalolx brand's native surface is obsidian, so
 * there is no theme switch, no stored preference and no device-following. (Previously a client component with light / dark / system
 * modes; removed with ThemeToggle.) Server component — nothing to hydrate. The .public-site class carries the dark --pub-* tokens
 * (globals.css); `dark` additionally lets any Tailwind `dark:` utilities in shared components resolve to their dark values.
 */
export function PublicThemeShell({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("public-site dark bg-pub-bg text-pub-text", className)}>{children}</div>;
}
