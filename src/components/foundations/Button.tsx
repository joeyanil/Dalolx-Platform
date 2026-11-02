"use client";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "destructive";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

// Motion addendum §15: tactile without appearing animated — active state
// uses a 1px compression, never a scale-down; loading keeps label spatially
// stable rather than swapping the whole button for a spinner.
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", loading, disabled, className, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-md font-medium",
          "border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          "active:translate-y-px",
          // DURATION.fast (160ms) as a class: a server-rendered style="" attribute is dropped by the CSP.
          "transition-[background-color,border-color,color,transform] duration-[160ms]",
          variant === "primary" && "bg-action text-background border-action hover:bg-action-hover dark:bg-action-dark dark:text-action dark:border-action-dark dark:hover:bg-action-dark-hover",
          variant === "secondary" && "bg-surface text-text-primary border-border-strong hover:bg-background dark:bg-surface-dark dark:text-text-primary-dark dark:border-border-strong-dark",
          variant === "ghost" && "bg-transparent text-text-primary border-transparent hover:bg-background dark:text-text-primary-dark dark:hover:bg-surface-dark",
          variant === "destructive" && "bg-error text-background border-error hover:opacity-90",
          size === "sm" && "h-8 px-3 text-body-sm",
          size === "md" && "h-10 px-4 text-body",
          size === "lg" && "h-12 px-6 text-body",
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        <span>{children}</span>
      </button>
    );
  }
);
Button.displayName = "Button";
