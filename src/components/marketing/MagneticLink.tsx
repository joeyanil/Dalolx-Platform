"use client";

import Link from "next/link";
import { useRef, type ComponentProps } from "react";
import { useIsoLayoutEffect } from "@/hooks/useMounted";
import { ensureGsap } from "@/lib/gsap";

/**
 * A <Link> that leans toward a fine pointer (gsap.quickTo). Touch devices and
 * reduced-motion users get a plain link — no hover physics on a finger.
 * The transform is on an inner span so the focus ring / hit area stay stable.
 */
export function MagneticLink({ children, strength = 0.28, ...props }: ComponentProps<typeof Link> & { strength?: number }) {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);

  useIsoLayoutEffect(() => {
    const link = linkRef.current;
    const inner = innerRef.current;
    if (!link || !inner) return;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduce) return;
    const gsap = ensureGsap();
    const qx = gsap.quickTo(inner, "x", { duration: 0.5, ease: "power3.out" });
    const qy = gsap.quickTo(inner, "y", { duration: 0.5, ease: "power3.out" });
    const move = (e: PointerEvent) => {
      const r = link.getBoundingClientRect();
      qx((e.clientX - (r.left + r.width / 2)) * strength);
      qy((e.clientY - (r.top + r.height / 2)) * strength);
    };
    const leave = () => {
      qx(0);
      qy(0);
    };
    link.addEventListener("pointermove", move);
    link.addEventListener("pointerleave", leave);
    return () => {
      link.removeEventListener("pointermove", move);
      link.removeEventListener("pointerleave", leave);
      gsap.killTweensOf(inner);
    };
  }, [strength]);

  return (
    <Link ref={linkRef} {...props}>
      <span ref={innerRef} className="inline-flex items-center gap-2">
        {children}
      </span>
    </Link>
  );
}
