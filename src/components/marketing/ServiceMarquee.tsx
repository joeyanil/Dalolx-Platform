"use client";

import { ScrollBasedVelocity } from "./source/ScrollBasedVelocity";

/**
 * Scroll-velocity marquee (ScrollBasedVelocity) — service names only. Decorative:
 * the source component is aria-hidden; the same names are real links right below.
 */
export function ServiceMarquee({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  const text = `${names.join("  ·  ")}  ·  `;
  return (
    <div className="overflow-hidden border-y border-white/10 bg-[#0F0F12] py-6">
      <ScrollBasedVelocity
        text={text}
        default_velocity={2}
        className="py-1 text-5xl font-black uppercase tracking-tight text-transparent [-webkit-text-stroke:1.5px_#F26B45] md:text-7xl"
      />
    </div>
  );
}
