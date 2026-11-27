"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

type Theme = "light" | "dark";

/**
 * Light / dark switch for the signed-in areas. The choice is kept in a cookie (so the server draws the right theme on the very
 * first paint, with no flash) and applied straight away. Where the browser supports it, the new theme spreads out from the
 * button as a circle; with reduced motion it simply switches.
 */
export function ThemeToggle({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);

  const apply = (next: Theme) => {
    const dash = document.querySelector(".dash");
    dash?.classList.toggle("dark", next === "dark");
    document.documentElement.classList.toggle("dark", next === "dark");
    document.cookie = `dalolx-theme=${next}; path=/; max-age=31536000; samesite=lax`;
    setTheme(next);
  };

  const onClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const calm = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    if (calm && typeof doc.startViewTransition === "function") {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const transition = doc.startViewTransition(() => apply(next));
      transition.ready
        .then(() => document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 520, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
        ))
        .catch(() => undefined);
    } else {
      apply(next);
    }
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      className="clay clay-press inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-dash-text-2 hover:text-dash-text"
    >
      {theme === "dark" ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
    </button>
  );
}

/**
 * Mirrors the signed-in theme onto the page root while a signed-in screen is showing, so things drawn outside the frame
 * (toasts, dialogs) match it. The public site never carries it, so it is taken off again when the person leaves.
 */
export function ThemeSync({ dark }: { dark: boolean }) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", dark);
    return () => root.classList.remove("dark");
  }, [dark]);
  return null;
}
