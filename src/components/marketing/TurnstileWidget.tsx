"use client";

import { useEffect, useRef } from "react";

/**
 * Cloudflare Turnstile ("are you human") widget. Renders nothing unless a site key is configured.
 * Loads Cloudflare's script lazily (the /contact CSP allows exactly that one origin), reports the
 * one-time token upward, clears it when it expires, and can be re-armed via `resetSignal` (tokens
 * are single-use, so a failed submit needs a fresh one).
 */
type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loader: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loader ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = SRC;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      loader = null;
      reject(new Error("turnstile script failed to load"));
    };
    document.head.appendChild(el);
  });
  return loader;
}

export function TurnstileWidget({ siteKey, onToken, theme = "auto", resetSignal = 0 }: { siteKey: string; onToken: (token: string | null) => void; theme?: "auto" | "light" | "dark"; resetSignal?: number }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const idRef = useRef<string | undefined>(undefined);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !hostRef.current || !window.turnstile) return;
        idRef.current = window.turnstile.render(hostRef.current, {
          sitekey: siteKey,
          theme,
          callback: (t: string) => onTokenRef.current(t),
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": () => onTokenRef.current(null),
        });
      })
      .catch(() => onTokenRef.current(null));
    return () => {
      cancelled = true;
      if (idRef.current) window.turnstile?.remove(idRef.current);
      idRef.current = undefined;
    };
  }, [siteKey, theme]);

  useEffect(() => {
    if (resetSignal > 0 && idRef.current) {
      onTokenRef.current(null);
      window.turnstile?.reset(idRef.current);
    }
  }, [resetSignal]);

  return <div ref={hostRef} className="min-h-[65px]" />;
}
