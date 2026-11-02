"use client";
import { useEffect, useState, type ReactNode } from "react";
import { usePrefersReducedMotion } from "./reduced-motion";
import { DURATION, EASING } from "./motion";

interface FadeSlideProps {
  children: ReactNode;
  show?: boolean;
  distance?: number; // px
  duration?: keyof typeof DURATION;
  className?: string;
}

/** The default page-enter treatment (motion addendum §5): opacity 0->1,
 *  translateY 4px->0, ~160-220ms — subtle enough to read as continuity, not
 *  "an animation." */
export function FadeSlide({ children, show = true, distance = 4, duration = "normal", className }: FadeSlideProps) {
  const reduced = usePrefersReducedMotion();
  const [entered, setEntered] = useState(reduced);

  useEffect(() => {
    if (reduced) return;
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, [reduced]);

  const visible = show && (reduced || entered);

  return (
    <div
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transform: reduced ? "none" : `translateY(${visible ? 0 : distance}px)`,
        transition: reduced ? "none" : transitionFor(duration),
      }}
    >
      {children}
    </div>
  );
}

function transitionFor(duration: keyof typeof DURATION) {
  return `opacity ${DURATION[duration]}ms ${EASING.standard}, transform ${DURATION[duration]}ms ${EASING.standard}`;
}
