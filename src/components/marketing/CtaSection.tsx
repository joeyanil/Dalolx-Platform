"use client";

import { ArrowUpRight } from "lucide-react";
import { COPY } from "@/content/copy";
import { MagneticLink } from "./MagneticLink";
import { Reveal } from "./Reveal";
import { SplitHeading } from "./SplitHeading";

export function CtaSection({ heading = COPY.cta.heading, body = COPY.cta.body }: { heading?: string; body?: string }) {
  return (
    <section aria-labelledby="cta-heading" className="relative overflow-hidden bg-[#080A0F] py-24 text-[#F4F7FC]">
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_0%,rgba(92,227,252,0.22),transparent_55%),radial-gradient(ellipse_at_10%_100%,rgba(90,123,255,0.14),transparent_50%)]" />
      <Reveal className="relative mx-auto flex max-w-6xl flex-col items-start gap-8 px-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-xl">
          <SplitHeading as="h2" id="cta-heading" className="text-3xl font-black tracking-tight sm:text-5xl">{heading}</SplitHeading>
          <p data-reveal className="mt-4 text-[#AAB4CC]">{body}</p>
        </div>
        <div data-reveal>
          <MagneticLink
            href="/contact"
            className="inline-flex min-h-[56px] cursor-pointer items-center rounded-full bg-[#5CE3FC] px-8 text-base font-semibold text-[#0B0E17] transition-colors hover:bg-[#7FEBFD] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F4F7FC]"
          >
            {COPY.cta.button} <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
          </MagneticLink>
        </div>
      </Reveal>
    </section>
  );
}
