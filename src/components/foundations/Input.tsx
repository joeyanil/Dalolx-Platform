"use client";
import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  error?: string;
  label?: string;
  hint?: string;
}

// Motion addendum §23: field errors get "a slight visual emphasis, not
// aggressive motion" — a border-color change, never a shake.
export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ error, label, hint, id, className, ...props }, ref) => {
    const inputId = id ?? props.name;
    const errorId = error ? `${inputId}-error` : undefined;
    const hintId = hint ? `${inputId}-hint` : undefined;

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-label font-medium text-text-primary dark:text-text-primary-dark">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={cn(errorId, hintId) || undefined}
          className={cn(
            "h-10 rounded-md border bg-surface px-3 text-body text-text-primary transition-colors",
            "placeholder:text-text-tertiary",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            "dark:bg-surface-dark dark:text-text-primary-dark",
            error ? "border-error" : "border-border-subtle dark:border-border-subtle-dark",
            className
          )}
          {...props}
        />
        {hint && !error && (
          <p id={hintId} className="text-caption text-text-tertiary">{hint}</p>
        )}
        {error && (
          <p id={errorId} role="alert" className="text-caption text-error">{error}</p>
        )}
      </div>
    );
  }
);
Input.displayName = "Input";
