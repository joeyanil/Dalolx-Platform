"use client";
import { useEffect, useState } from "react";

/**
 * Hard requirement (motion addendum §32): every animated surface must
 * respect prefers-reduced-motion, and functional behavior must never
 * depend on animation. Components read this hook and skip transforms/
 * durations entirely rather than merely shortening them.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const listener = (e: MediaQueryListEvent) => setReduced(e.matches);
    query.addEventListener("change", listener);
    return () => query.removeEventListener("change", listener);
  }, []);

  return reduced;
}
