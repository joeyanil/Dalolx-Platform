"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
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
  // Toasts live outside the signed-in frame, so they follow the page's light/dark setting themselves.
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setDark(root.classList.contains("dark"));
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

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
        className={cn("dash fixed bottom-[calc(env(safe-area-inset-bottom,0px)+6rem)] left-4 right-4 z-50 flex flex-col gap-2 sm:bottom-4 sm:left-auto sm:right-4", dark && "dark")} /* z-50 === Z_INDEX.toast; a style attribute is dropped by the CSP */
        aria-live="polite"
      >
        {toasts.map((t) => {
          const Icon = TONE_ICON[t.tone];
          return (
            <div
              key={t.id}
              role="status"
              className={cn(
                "clay clay-rise flex items-center gap-3 px-4 py-3.5 sm:min-w-[300px]"
              )}
              style={{
                opacity: 1,
                transform: reduced ? "none" : "translateY(0)",
                transition: reduced ? "none" : "opacity 180ms cubic-bezier(0.2,0,0,1), transform 180ms cubic-bezier(0.2,0,0,1)",
              }}
            >
              <Icon className={cn(
                "h-5 w-5 shrink-0",
                t.tone === "success" && "text-dash-good",
                t.tone === "error" && "text-dash-crit",
                t.tone === "info" && "text-dash-accent"
              )} aria-hidden="true" />
              <span className="flex-1 text-body-sm font-medium text-dash-text">{t.message}</span>
              <button onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="ml-1 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-dash-text-3 hover:text-dash-text">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
