"use client";

import type { ReactNode } from "react";
import { Reveal } from "./Reveal";
import { SplitHeading } from "./SplitHeading";

/** Compact dark page header for interior pages (services, work, about, contact, legal). */
export function PageHero({ eyebrow, title, lead, children }: { eyebrow?: string; title: string; lead?: string; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden bg-[#080A0F] text-[#F4F7FC]">
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_85%_0%,rgba(92,227,252,0.2),transparent_55%)]" />
      <Reveal className="relative mx-auto max-w-6xl px-6 pb-16 pt-14 sm:pb-20 sm:pt-20">
        {eyebrow && <p data-reveal className="text-xs font-semibold uppercase tracking-[0.26em] text-[#5CE3FC]">{eyebrow}</p>}
        <SplitHeading as="h1" className={`${eyebrow ? "mt-4" : ""} max-w-3xl text-4xl font-black leading-[1.05] tracking-tight sm:text-6xl`}>{title}</SplitHeading>
        {lead && <p data-reveal className="mt-5 max-w-2xl text-lg leading-relaxed text-[#AAB4CC]">{lead}</p>}
        {children && <div data-reveal className="mt-8">{children}</div>}
      </Reveal>
    </section>
  );
}
