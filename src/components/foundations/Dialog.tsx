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
      // The transition is a class, not a style attribute: the site's content policy blocks style attributes in server HTML.
      className={cn("clay clay-float m-auto w-[min(520px,calc(100vw-2rem))] overflow-hidden p-0 text-dash-text backdrop:bg-black/55 backdrop:backdrop-blur-sm", reduced ? "transition-none" : "transition-[opacity,transform] duration-200 ease-out")}
    >
      <div className="flex items-center justify-between px-6 pt-5">
        <h2 id="dialog-title" className={cn("text-h4 font-bold", destructive ? "text-dash-crit" : "text-dash-text")}>
          {title}
        </h2>
        <button onClick={onClose} aria-label="Close dialog" className="clay clay-press inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-dash-text-2 hover:text-dash-text">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="px-6 py-4 text-body-sm text-dash-text-2">{children}</div>
      {footer && <div className="flex justify-end gap-3 px-6 pb-6 pt-2">{footer}</div>}
    </dialog>
  );
}
