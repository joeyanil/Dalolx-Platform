"use client";
import { usePrefersReducedMotion } from "@/components/foundations/motion/reduced-motion";
import { cn } from "@/lib/cn";

interface TypingIndicatorProps {
  names: string[];
}

export function TypingIndicator({ names }: TypingIndicatorProps) {
  const reduced = usePrefersReducedMotion();
  if (names.length === 0) return null;

  const label =
    names.length === 1
      ? `${names[0]} is typing…`
      : names.length === 2
        ? `${names[0]} and ${names[1]} are typing…`
        : `${names.length} people are typing…`;

  return (
    <div className="flex items-center gap-1.5 px-4 pb-1 text-caption text-text-tertiary" aria-live="polite">
      <span className="flex gap-0.5">
        <span className={cn("h-1 w-1 rounded-full bg-text-tertiary", !reduced && "animate-bounce [animation-delay:-0.3s]")} />
        <span className={cn("h-1 w-1 rounded-full bg-text-tertiary", !reduced && "animate-bounce [animation-delay:-0.15s]")} />
        <span className={cn("h-1 w-1 rounded-full bg-text-tertiary", !reduced && "animate-bounce")} />
      </span>
      {label}
    </div>
  );
}
