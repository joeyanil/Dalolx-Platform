"use client";

/**
 * NOT in the supplied source pack: the pack contained the usage demo and three
 * example consumers of "../ui/floating-panel" but not the primitives themselves.
 * This implements that exact API (Root, Trigger, Content, Form, Body, Header,
 * Label, Textarea, Footer, CloseButton, SubmitButton, Button) — a trigger that
 * morphs into a panel via a shared motion layoutId — in Dalolx charcoal + gold.
 *
 * Accessibility: role="dialog", Esc + outside-click close, focus moves into the
 * panel on open and returns to the trigger on close, reduced-motion aware.
 * USAGE: QuickBriefPanel (site-wide "Start a project" note that hands off to /contact).
 */

import { X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import * as React from "react";
import { cn } from "@/lib/cn";

interface PanelContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  uid: string;
  note: string;
  setNote: (note: string) => void;
  title: string;
  setTitle: (title: string) => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}

const PanelContext = React.createContext<PanelContextValue | null>(null);

function usePanel() {
  const ctx = React.useContext(PanelContext);
  if (!ctx) throw new Error("FloatingPanel parts must be used inside <FloatingPanelRoot>");
  return ctx;
}

const SPRING = { type: "spring" as const, stiffness: 420, damping: 34, mass: 0.9 };

export function FloatingPanelRoot({
  children,
  className,
  onOpenChange,
}: {
  children: React.ReactNode;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpenState] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [title, setTitle] = React.useState("");
  const uid = React.useId();
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const setOpen = React.useCallback(
    (next: boolean) => {
      setOpenState(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const value = React.useMemo(
    () => ({ open, setOpen, uid, note, setNote, title, setTitle, triggerRef }),
    [open, setOpen, uid, note, title],
  );

  return (
    <PanelContext.Provider value={value}>
      <MotionConfig reducedMotion="user">
        <div className={cn("relative inline-block", className)}>{children}</div>
      </MotionConfig>
    </PanelContext.Provider>
  );
}

export function FloatingPanelTrigger({
  children,
  className,
  title,
}: {
  children: React.ReactNode;
  className?: string;
  title: string;
}) {
  const { open, setOpen, uid, setTitle, triggerRef } = usePanel();
  React.useEffect(() => setTitle(title), [title, setTitle]);
  return (
    <motion.button
      ref={triggerRef}
      type="button"
      layoutId={`floating-panel-${uid}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => setOpen(true)}
      className={cn(
        "inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-[#F26B45]/40 bg-[#202024] px-5 py-2.5 text-sm font-semibold text-[#F6F4EF] shadow-lg shadow-black/30 transition-colors hover:border-[#F26B45] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F26B45]",
        open && "invisible",
        className,
      )}
    >
      {children}
    </motion.button>
  );
}

export function FloatingPanelContent({ children, className }: { children: React.ReactNode; className?: string }) {
  const { open, setOpen, uid, title, triggerRef } = usePanel();
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !triggerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    // move focus into the panel (first field)
    const t = window.setTimeout(() => ref.current?.querySelector<HTMLElement>("textarea, input, button")?.focus(), 60);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.clearTimeout(t);
    };
  }, [open, setOpen, triggerRef]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          role="dialog"
          aria-label={title}
          layoutId={`floating-panel-${uid}`}
          transition={SPRING}
          className={cn(
            "absolute bottom-0 right-0 z-50 max-w-[calc(100vw-2rem)] origin-bottom-right overflow-hidden rounded-2xl border border-[#F26B45]/35 bg-[#202024] text-[#F6F4EF] shadow-2xl shadow-black/50",
            className,
          )}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function FloatingPanelForm({
  children,
  onSubmit,
  className,
}: {
  children: React.ReactNode;
  onSubmit?: (note: string) => void;
  className?: string;
}) {
  const { note, setOpen, setNote } = usePanel();
  return (
    <form
      className={cn("flex flex-col", className)}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.(note);
        setNote("");
        setOpen(false);
      }}
    >
      {children}
    </form>
  );
}

export const FloatingPanelBody = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn("flex flex-col gap-2 p-4", className)}>{children}</div>
);

export const FloatingPanelHeader = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn("border-b border-white/10 px-4 py-3 text-sm font-semibold", className)}>{children}</div>
);

export const FloatingPanelLabel = ({
  children,
  htmlFor,
  className,
}: {
  children: React.ReactNode;
  htmlFor: string;
  className?: string;
}) => (
  <label htmlFor={htmlFor} className={cn("text-xs font-semibold uppercase tracking-[0.16em] text-[#F26B45]", className)}>
    {children}
  </label>
);

export function FloatingPanelTextarea({ className, id, placeholder }: { className?: string; id: string; placeholder?: string }) {
  const { note, setNote } = usePanel();
  return (
    <textarea
      id={id}
      value={note}
      placeholder={placeholder}
      maxLength={600}
      onChange={(e) => setNote(e.target.value)}
      className={cn(
        "min-h-[96px] w-full resize-none rounded-lg border border-white/15 bg-[#16161A] p-3 text-base text-[#F6F4EF] placeholder:text-[#9A9892] focus:border-[#F26B45] focus:outline-none focus:ring-2 focus:ring-[#F26B45]/40",
        className,
      )}
    />
  );
}

export const FloatingPanelFooter = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn("flex items-center justify-between gap-2 border-t border-white/10 px-4 py-3", className)}>{children}</div>
);

export function FloatingPanelCloseButton({ className }: { className?: string }) {
  const { setOpen, triggerRef } = usePanel();
  return (
    <button
      type="button"
      aria-label="Close"
      onClick={() => {
        setOpen(false);
        triggerRef.current?.focus();
      }}
      className={cn(
        "inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-[#B9B7B0] transition-colors hover:bg-white/10 hover:text-[#F6F4EF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F26B45]",
        className,
      )}
    >
      <X className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

export function FloatingPanelSubmitButton({ className, children = "Continue" }: { className?: string; children?: React.ReactNode }) {
  const { note } = usePanel();
  return (
    <button
      type="submit"
      disabled={note.trim().length === 0}
      className={cn(
        "inline-flex min-h-[44px] cursor-pointer items-center rounded-full bg-[#F26B45] px-5 text-sm font-semibold text-[#16161A] transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F6F4EF] disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    >
      {children}
    </button>
  );
}

export const FloatingPanelButton = ({
  children,
  onClick,
  className,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
}) => (
  <button type="button" onClick={onClick} className={cn("cursor-pointer text-left", className)}>
    {children}
  </button>
);
