"use client";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "destructive";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

/**
 * Clay buttons. Resting they sit raised; hovering lifts them; pressing sinks them in. Primary is the accent colour, and a
 * busy button keeps its size (the label stays in place, hidden, while the spinner shows) so nothing around it jumps.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", loading, disabled, className, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(
          "relative inline-flex cursor-pointer items-center justify-center gap-2 rounded-full font-semibold",
          "disabled:cursor-not-allowed disabled:opacity-55",
          variant === "primary" && "clay-accent clay-press",
          variant === "secondary" && "clay clay-press text-dash-text",
          variant === "ghost" && "bg-transparent text-dash-text-2 transition-colors hover:bg-dash-soft hover:text-dash-text",
          variant === "destructive" && "clay-press bg-dash-crit text-white dark:text-[#2b0b07] shadow-[0_12px_22px_-10px_rgb(var(--d-crit)/0.55),inset_0_-4px_8px_rgb(0_0_0/0.2),inset_0_3px_4px_rgb(255_255_255/0.3)]",
          size === "sm" && "min-h-[44px] px-4 text-body-sm sm:min-h-[36px]",
          size === "md" && "min-h-[44px] px-6 text-body-sm",
          size === "lg" && "min-h-[52px] px-8 text-body",
          className,
        )}
        {...props}
      >
        <span className={cn("inline-flex items-center gap-2 transition-opacity duration-150", loading && "opacity-0")}>{children}</span>
        {loading && (
          <span className="absolute inset-0 grid place-items-center">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          </span>
        )}
      </button>
    );
  },
);
Button.displayName = "Button";
