"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { COPY } from "@/content/copy";
import { Reveal } from "./Reveal";
import { SplitHeading } from "./SplitHeading";
import { ServiceStatusPill } from "./ServiceStatusPill";
import { ThreeDCarousel } from "./source/ThreeDCarousel";
import type { PublicService } from "@/server/public/content";

/**
 * Landing "What we do": the service catalogue as a 3D ring (ThreeDCarousel). Each
 * card is a real link to /services/[slug]. Before hydration / with reduced motion /
 * with fewer than 3 services it is an ordinary grid of the same cards.
 */
function ServiceCard({ service }: { service: PublicService }) {
  return (
    <Link
      href={`/services/${service.slug}`}
      className="group flex h-full w-full cursor-pointer flex-col justify-between rounded-2xl border border-white/10 bg-gradient-to-b from-[#2A2A30] to-[#202024] p-6 transition-colors hover:border-[#F26B45]/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F26B45]"
    >
      <div>
        {service.categoryName && <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9A9892]">{service.categoryName}</p>}
        <h3 className="mt-2 text-xl font-bold leading-tight text-[#F6F4EF]">{service.name}</h3>
        {service.description && <p className="mt-3 line-clamp-4 text-sm leading-relaxed text-[#B9B7B0]">{service.description}</p>}
      </div>
      <div className="mt-4 flex items-center justify-between">
        <ServiceStatusPill status={service.status} />
        <ArrowUpRight className="h-5 w-5 text-[#F26B45] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
      </div>
    </Link>
  );
}

export function ServicesShowcase({ services }: { services: PublicService[] }) {
  if (services.length === 0) return null;
  const shown = services.slice(0, 8);
  return (
    <section aria-labelledby="what-we-do" data-tone="paper" className="bg-pub-bg py-20 text-pub-text sm:py-28">
      <div className="mx-auto max-w-6xl px-6">
        <Reveal className="max-w-2xl">
          <p data-reveal className="text-xs font-semibold uppercase tracking-[0.24em] text-pub-accent-text">{COPY.home.services.eyebrow}</p>
          <SplitHeading as="h2" id="what-we-do" className="mt-3 text-3xl font-black tracking-tight sm:text-5xl">
            {COPY.home.services.heading}
          </SplitHeading>
          <p data-reveal className="mt-4 text-pub-text-2">
            {COPY.home.services.blurb}
          </p>
        </Reveal>
        <ThreeDCarousel className="mt-12" label="Dalolx services" items={shown} renderCard={(s) => <ServiceCard service={s} />} />
        <div className="mt-8 flex justify-center">
          <Link href="/services" className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-sm font-semibold text-pub-accent-text hover:text-pub-text">
            {COPY.home.services.browseAll} <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
