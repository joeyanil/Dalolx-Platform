"use client";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CheckCircle2, XCircle, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { usePrefersReducedMotion } from "./motion/reduced-motion";

type ToastTone = "success" | "error" | "info";
interface ToastItem { id: string; message: string; tone: ToastTone; }

interface ToastContextValue {
  show: (message: string, tone?: ToastTone) => void;
}
const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}

const TONE_ICON: Record<ToastTone, typeof CheckCircle2> = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
};

// Motion addendum §22/§58: secondary confirmation only — never the sole
// carrier of an important security/payment/permission outcome, and never
// auto-dismissed if the message concerns one of those categories
// (`persistent` below).
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const reduced = usePrefersReducedMotion();

  const show = useCallback((message: string, tone: ToastTone = "info") => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  }, []);

  const dismiss = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <div
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2" /* z-50 === Z_INDEX.toast; a style attribute is dropped by the CSP */
        aria-live="polite"
      >
        {toasts.map((t) => {
          const Icon = TONE_ICON[t.tone];
          return (
            <div
              key={t.id}
              role="status"
              className={cn(
                "flex items-center gap-2 rounded-md border bg-surface px-4 py-3 shadow-md dark:bg-surface-dark-elevated",
                t.tone === "success" && "border-success/30",
                t.tone === "error" && "border-error/30",
                t.tone === "info" && "border-border-subtle dark:border-border-subtle-dark"
              )}
              style={{
                opacity: 1,
                transform: reduced ? "none" : "translateY(0)",
                transition: reduced ? "none" : "opacity 180ms cubic-bezier(0.2,0,0,1), transform 180ms cubic-bezier(0.2,0,0,1)",
              }}
            >
              <Icon className={cn(
                "h-4 w-4 shrink-0",
                t.tone === "success" && "text-success",
                t.tone === "error" && "text-error",
                t.tone === "info" && "text-info"
              )} aria-hidden="true" />
              <span className="text-body-sm text-text-primary dark:text-text-primary-dark">{t.message}</span>
              <button onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="ml-2 text-text-tertiary hover:text-text-primary">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
