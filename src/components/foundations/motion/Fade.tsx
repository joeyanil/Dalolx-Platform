"use client";
import { useEffect, useState, type ReactNode } from "react";
import { usePrefersReducedMotion } from "./reduced-motion";
import { DURATION, EASING } from "./motion";

interface FadeProps {
  children: ReactNode;
  show?: boolean;
  duration?: keyof typeof DURATION;
  className?: string;
}

/** Level 3 contextual-entrance primitive — opacity only, per §4's rule to
 *  prefer transform/opacity over layout properties. */
export function Fade({ children, show = true, duration = "normal", className }: FadeProps) {
  const reduced = usePrefersReducedMotion();
  const [mounted, setMounted] = useState(reduced);

  useEffect(() => {
    if (reduced) return;
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, [reduced]);

  const visible = show && (reduced || mounted);

  return (
    <div
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transition: reduced ? "none" : `opacity ${DURATION[duration]}ms ${EASING.standard}`,
      }}
    >
      {children}
    </div>
  );
}
