"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { usePrefersReducedMotion } from "./motion/reduced-motion";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** High-risk actions get stronger visual hierarchy per motion addendum §9,
   *  not more dramatic animation. */
  destructive?: boolean;
}

// Native <dialog> handles the hard accessibility problems correctly out of
// the box: top-layer stacking (no z-index fights), focus trapping, and
// Escape-to-close — chosen deliberately over a hand-rolled implementation
// or a new dependency (motion addendum §53's "don't add a library unless
// the stack can't cleanly do it").
export function Dialog({ open, onClose, title, children, footer, destructive }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduced = usePrefersReducedMotion();
  const triggerRef = useRef<Element | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open) {
      triggerRef.current = document.activeElement;
      if (!el.open) el.showModal();
      document.body.style.overflow = "hidden";
    } else {
      if (el.open) el.close();
      document.body.style.overflow = "";
      if (triggerRef.current instanceof HTMLElement) triggerRef.current.focus();
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      aria-labelledby="dialog-title"
      className={cn(
        "m-auto rounded-lg border border-border-subtle bg-surface p-0 backdrop:bg-black/40",
        "dark:border-border-subtle-dark dark:bg-surface-dark",
        "w-[min(480px,calc(100vw-2rem))]"
      )}
      style={{
        transition: reduced ? "none" : "opacity 200ms cubic-bezier(0.2,0,0,1), transform 200ms cubic-bezier(0.2,0,0,1)",
      }}
    >
      <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4 dark:border-border-subtle-dark">
        <h2 id="dialog-title" className={cn("text-h4-sm font-semibold", destructive ? "text-error" : "text-text-primary dark:text-text-primary-dark")}>
          {title}
        </h2>
        <button onClick={onClose} aria-label="Close dialog" className="text-text-tertiary hover:text-text-primary">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="px-5 py-4">{children}</div>
      {footer && <div className="flex justify-end gap-2 border-t border-border-subtle px-5 py-4 dark:border-border-subtle-dark">{footer}</div>}
    </dialog>
  );
}
