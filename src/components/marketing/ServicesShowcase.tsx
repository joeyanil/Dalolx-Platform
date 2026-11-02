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
      className="group flex h-full w-full cursor-pointer flex-col justify-between rounded-2xl border border-white/10 bg-gradient-to-b from-[#181E31] to-[#121726] p-6 transition-colors hover:border-[#5CE3FC]/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5CE3FC]"
    >
      <div>
        {service.categoryName && <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8793AE]">{service.categoryName}</p>}
        <h3 className="mt-2 text-xl font-bold leading-tight text-[#F4F7FC]">{service.name}</h3>
        {service.description && <p className="mt-3 line-clamp-4 text-sm leading-relaxed text-[#AAB4CC]">{service.description}</p>}
      </div>
      <div className="mt-4 flex items-center justify-between">
        <ServiceStatusPill status={service.status} />
        <ArrowUpRight className="h-5 w-5 text-[#5CE3FC] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
      </div>
    </Link>
  );
}

export function ServicesShowcase({ services }: { services: PublicService[] }) {
  if (services.length === 0) return null;
  const shown = services.slice(0, 8);
  return (
    <section aria-labelledby="what-we-do" className="bg-[#0B0E17] py-20 text-[#F4F7FC] sm:py-28">
      <div className="mx-auto max-w-6xl px-6">
        <Reveal className="max-w-2xl">
          <p data-reveal className="text-xs font-semibold uppercase tracking-[0.24em] text-[#5CE3FC]">{COPY.home.services.eyebrow}</p>
          <SplitHeading as="h2" id="what-we-do" className="mt-3 text-3xl font-black tracking-tight sm:text-5xl">
            {COPY.home.services.heading}
          </SplitHeading>
          <p data-reveal className="mt-4 text-[#AAB4CC]">
            {COPY.home.services.blurb}
          </p>
        </Reveal>
        <ThreeDCarousel className="mt-12" label="Dalolx services" items={shown} renderCard={(s) => <ServiceCard service={s} />} />
        <div className="mt-8 flex justify-center">
          <Link href="/services" className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-sm font-semibold text-[#9BEEFE] hover:text-[#F4F7FC]">
            {COPY.home.services.browseAll} <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
