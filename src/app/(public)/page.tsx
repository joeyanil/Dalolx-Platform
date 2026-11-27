import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { DalolxIntro } from "@/components/intro/DalolxIntro";
import { CtaSection } from "@/components/marketing/CtaSection";
import { HeroSection } from "@/components/marketing/HeroSection";
import { HomeFaq } from "@/components/marketing/HomeFaq";
import { JsonLd } from "@/components/marketing/JsonLd";
import { ProcessSection } from "@/components/marketing/ProcessSection";
import { ProjectBento } from "@/components/marketing/ProjectBento";
import { Reveal } from "@/components/marketing/Reveal";
import { ServiceMarquee } from "@/components/marketing/ServiceMarquee";
import { ServiceStatusCards } from "@/components/marketing/ServiceStatusCards";
import { ServicesShowcase } from "@/components/marketing/ServicesShowcase";
import { SplitHeading } from "@/components/marketing/SplitHeading";
import { TestimonialSection } from "@/components/marketing/TestimonialSection";
import { WorkGrid } from "@/components/marketing/WorkGrid";
import { COPY } from "@/content/copy";
import { absoluteUrl, SITE_DESCRIPTION } from "@/lib/site";
import { getPortfolio, getServices, getTestimonials } from "@/server/public/content";

// Public + cookie-less => safe to cache (10_PUBLIC_SITE §2). Content edits show within 5 minutes.
export const revalidate = 300;

export const metadata: Metadata = {
  title: { absolute: COPY.home.seoTitle },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const [services, portfolio, testimonials] = await Promise.all([getServices(), getPortfolio(3), getTestimonials(2)]);
  // "coming soon" is shown honestly in the catalogue, but never advertised as something we currently offer.
  const offered = services.filter((s) => s.status !== "coming_soon").map((s) => s.name);

  return (
    <>
      <DalolxIntro />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "Dalolx",
          url: absoluteUrl("/"),
          logo: absoluteUrl("/brand/og.png"),
          description: SITE_DESCRIPTION,
        }}
      />
      <HeroSection serviceNames={offered.slice(0, 6)} />
      <ServiceMarquee names={offered} />
      <ServicesShowcase services={services} />
      <ProcessSection />
      <ProjectBento />
      <ServiceStatusCards services={services} />

      {portfolio.length > 0 && (
        <section aria-labelledby="recent-work" data-tone="sand" className="bg-pub-bg py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-6">
            <Reveal className="flex items-end justify-between gap-6">
              <SplitHeading as="h2" id="recent-work" className="text-3xl font-black tracking-tight text-pub-text sm:text-5xl">{COPY.home.work.heading}</SplitHeading>
              <Link data-reveal href="/portfolio" className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-body-sm font-semibold text-pub-accent-text">
                {COPY.home.work.viewAll} <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Reveal>
            <div className="mt-10">
              <WorkGrid projects={portfolio} />
            </div>
            {portfolio.length < 3 && (
              <Link href="/contact" className="mt-8 flex min-h-[44px] cursor-pointer flex-col items-start justify-between gap-3 rounded-2xl border border-dashed border-pub-border-strong p-6 transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-pub-accent active:scale-[0.99] sm:flex-row sm:items-center">
                <span>
                  <span className="block text-lg font-bold text-pub-text">Your project could be the next one here.</span>
                  <span className="mt-1 block text-body-sm text-pub-text-2">New case studies appear as projects are delivered.</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-pub-accent-text">Tell us about it <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></span>
              </Link>
            )}
          </div>
        </section>
      )}

      <TestimonialSection testimonials={testimonials} />
      <HomeFaq />
      <CtaSection />
    </>
  );
}
