"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { WifiOff, RefreshCw, Download, X } from "lucide-react";

// 09_DASHBOARD_UI_SPEC.md §5 (PWA specifics):
//  - registers /sw.js (production only — a dev-server service worker caches
//    stale bundles and makes HMR confusing);
//  - update strategy: a new worker WAITS; we only tell it to take over when
//    the user clicks Refresh on the banner — never silently swapping code
//    under an active session;
//  - install prompt: the browser's deferred `beforeinstallprompt` is captured
//    and only fired from a user click, and only offered inside the signed-in
//    app surfaces, not on the marketing site;
//  - offline: an explicit "you're offline" state (no cached data is ever
//    shown as if it were current — see public/sw.js).
// Push-notification permission (also in §5) is intentionally NOT requested
// here: it needs a backend web-push sender, which is outside Phase 8's
// no-new-backend scope.

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const APP_PREFIXES = ["/dashboard", "/team", "/owner"];

export function PwaProvider({ register = process.env.NODE_ENV === "production" }: { register?: boolean }) {
  const pathname = usePathname() ?? "";
  const inApp = APP_PREFIXES.some((p) => pathname.startsWith(p));

  const [offline, setOffline] = useState(false);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installDismissed, setInstallDismissed] = useState(false);
  const reloading = useRef(false);

  // Connectivity. Initial state is "online" (matches server render); the real
  // value is read after mount so there's no hydration mismatch.
  useEffect(() => {
    setOffline(!navigator.onLine);
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Service worker registration + update detection.
  useEffect(() => {
    if (!register || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    let registration: ServiceWorkerRegistration | undefined;

    const track = (worker: ServiceWorker) => {
      worker.addEventListener("statechange", () => {
        // "installed" with an existing controller = an UPDATE (first-ever
        // install has no controller, and needs no prompt).
        if (worker.state === "installed" && navigator.serviceWorker.controller && !cancelled) setWaiting(worker);
      });
    };
    const onUpdateFound = () => { if (registration?.installing) track(registration.installing); };
    const checkForUpdate = () => { if (document.visibilityState === "visible") registration?.update().catch(() => {}); };

    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((reg) => {
        if (cancelled) return;
        registration = reg;
        if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
        reg.addEventListener("updatefound", onUpdateFound);
        document.addEventListener("visibilitychange", checkForUpdate);
      })
      .catch(() => {
        // Registration failure just means no PWA extras; the site works as normal.
      });

    return () => {
      cancelled = true;
      registration?.removeEventListener("updatefound", onUpdateFound);
      document.removeEventListener("visibilitychange", checkForUpdate);
    };
  }, [register]);

  // Deferred install prompt.
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setInstallEvent(e as BeforeInstallPromptEvent); };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (!waiting) return;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloading.current) return; // guard against a reload loop
      reloading.current = true;
      window.location.reload();
    });
    waiting.postMessage({ type: "SKIP_WAITING" });
  }, [waiting]);

  const install = useCallback(async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    setInstallEvent(null); // a prompt event can only be used once
  }, [installEvent]);

  const showInstall = Boolean(installEvent) && inApp && !installDismissed && !offline;
  if (!offline && !waiting && !showInstall) return null;

  const bar = "flex items-center justify-between gap-3 border-b px-4 py-2 text-body-sm";
  const tone = "border-border-subtle bg-surface text-text-primary dark:border-border-subtle-dark dark:bg-surface-dark dark:text-text-primary-dark";
  const btn = "inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-3 text-body-sm font-medium bg-action text-background hover:bg-action-hover dark:bg-action-dark dark:text-action-active dark:hover:bg-action-dark-hover";

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-50 flex flex-col pt-[env(safe-area-inset-top,0px)]"
    >
      {offline && (
        <div className={`${bar} ${tone}`}>
          <span className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            You&apos;re offline. Reconnect to load or update project data.
          </span>
        </div>
      )}
      {waiting && (
        <div className={`${bar} ${tone}`}>
          <span>A new version of Dalolx is available.</span>
          <button type="button" onClick={applyUpdate} className={btn}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh
          </button>
        </div>
      )}
      {showInstall && (
        <div className={`${bar} ${tone}`}>
          <span>Install Dalolx for quicker access.</span>
          <span className="flex items-center gap-2">
            <button type="button" onClick={install} className={btn}>
              <Download className="h-4 w-4" aria-hidden="true" /> Install
            </button>
            <button
              type="button"
              onClick={() => setInstallDismissed(true)}
              aria-label="Dismiss"
              className="flex h-8 w-8 items-center justify-center rounded-md text-text-tertiary hover:bg-background dark:hover:bg-surface-dark-raised"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
