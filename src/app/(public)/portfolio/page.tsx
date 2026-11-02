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
      <PageHero title={COPY.portfolio.hero.title} lead={COPY.portfolio.hero.lead} />
      <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
        {projects.length === 0 ? (
          <div className="rounded-2xl border border-pub-border bg-pub-surface p-8 text-center">
            <h2 className="text-h3 font-semibold text-pub-text">{COPY.portfolio.empty.heading}</h2>
            <p className="mx-auto mt-3 max-w-md text-body text-pub-text-2">{COPY.portfolio.empty.body}</p>
            <Link href="/contact" className="mt-6 inline-flex min-h-[48px] cursor-pointer items-center rounded-full bg-pub-action px-6 text-body font-medium text-pub-on-action hover:bg-pub-action-hover">{COPY.portfolio.empty.button}</Link>
          </div>
        ) : (
          <WorkGrid projects={projects} />
        )}
      </div>
      <CtaSection />
    </>
  );
}
