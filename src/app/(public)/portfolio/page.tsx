import type { Metadata } from "next";
import Link from "next/link";
import { COPY } from "@/content/copy";
import { CtaSection } from "@/components/marketing/CtaSection";
import { PageHero } from "@/components/marketing/PageHero";
import { WorkGrid } from "@/components/marketing/WorkGrid";
import { getPortfolio } from "@/server/public/content";

export const revalidate = 300;
export const metadata: Metadata = {
  title: COPY.portfolio.seoTitle,
  description: COPY.portfolio.seoDescription,
  alternates: { canonical: "/portfolio" },
};

export default async function PortfolioPage() {
  const projects = await getPortfolio();
  return (
    <>
      <PageHero title={projects.length === 0 ? COPY.portfolio.heroEmpty.title : COPY.portfolio.hero.title} lead={projects.length === 0 ? COPY.portfolio.heroEmpty.lead : COPY.portfolio.hero.lead} />
      <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
        {projects.length === 0 ? (
          <div className="rounded-2xl border border-pub-border bg-pub-surface p-8 text-center">
            <h2 className="text-h3 font-semibold text-pub-text">{COPY.portfolio.empty.heading}</h2>
            <p className="mx-auto mt-3 max-w-md text-body text-pub-text-2">{COPY.portfolio.empty.body}</p>
            <Link href="/contact" className="mt-6 inline-flex min-h-[48px] cursor-pointer items-center rounded-full bg-pub-action px-6 text-body font-medium text-pub-on-action transition-transform duration-150 hover:-translate-y-0.5 hover:bg-pub-action-hover active:scale-95">{COPY.portfolio.empty.button}</Link>
          </div>
        ) : (
          <>
          <WorkGrid projects={projects} />
          {projects.length < 3 && (
            <Link href="/contact" className="mt-8 flex min-h-[44px] cursor-pointer flex-col items-start justify-between gap-3 rounded-2xl border border-dashed border-pub-border-strong p-6 transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-pub-accent active:scale-[0.99] sm:flex-row sm:items-center">
              <span>
                <span className="block text-lg font-bold text-pub-text">Your project could be the next one here.</span>
                <span className="mt-1 block text-body-sm text-pub-text-2">New case studies appear as projects are delivered.</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-pub-accent-text">Tell us about it</span>
            </Link>
          )}
          </>
        )}
      </div>
      <CtaSection />
    </>
  );
}
