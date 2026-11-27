"use client";

import { ArrowUpRight } from "lucide-react";
import { COPY } from "@/content/copy";
import { Aurora } from "./Aurora";
import { MagneticLink } from "./MagneticLink";
import { Reveal } from "./Reveal";
import { SplitHeading } from "./SplitHeading";

export function CtaSection({ heading = COPY.cta.heading, body = COPY.cta.body }: { heading?: string; body?: string }) {
  return (
    <section aria-labelledby="cta-heading" data-tone="blush" className="bg-pub-bg px-3 py-16 sm:px-6 sm:py-24">
      <div className="pub-ink relative mx-auto max-w-6xl overflow-hidden rounded-[32px] py-16 sm:rounded-[44px] sm:py-20">
        <Aurora />
        <Reveal className="relative mx-auto flex max-w-5xl flex-col items-start gap-8 px-6 sm:flex-row sm:items-center sm:justify-between sm:px-10">
          <div className="max-w-xl">
            <SplitHeading as="h2" id="cta-heading" className="text-3xl font-black tracking-tight sm:text-5xl">{heading}</SplitHeading>
            <p data-reveal className="mt-4 text-pub-text-2">{body}</p>
          </div>
          <div data-reveal>
            <MagneticLink
              href="/contact"
              className="inline-flex min-h-[56px] cursor-pointer items-center gap-1.5 rounded-full bg-pub-action px-8 text-base font-semibold text-pub-on-action transition-colors hover:bg-pub-action-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pub-text"
            >
              {COPY.cta.button} <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
            </MagneticLink>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
