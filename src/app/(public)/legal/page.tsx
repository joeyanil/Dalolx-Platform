import type { Metadata } from "next";
import Link from "next/link";
import { COPY } from "@/content/copy";
import { PageHero } from "@/components/marketing/PageHero";
import { LEGAL_DOCS } from "@/lib/public-content";
import { getPublishedLegalKeys } from "@/server/public/content";

export const revalidate = 300;
export const metadata: Metadata = {
  title: COPY.legal.seoTitle,
  description: COPY.legal.seoDescription,
  alternates: { canonical: "/legal" },
};

export default async function LegalIndexPage() {
  const published = await getPublishedLegalKeys();
  return (
    <>
      <PageHero title={COPY.legal.hero.title} lead={COPY.legal.hero.lead} />
      <div className="mx-auto max-w-3xl px-6 py-14 sm:py-20">
        <ul className="divide-y divide-pub-border rounded-2xl border border-pub-border bg-pub-surface">
          {LEGAL_DOCS.map((d) => {
            const live = published.has(d.key);
            return (
              <li key={d.slug}>
                <Link href={`/legal/${d.slug}`} className="flex min-h-[64px] cursor-pointer items-center justify-between gap-4 px-6 py-4 transition-colors hover:bg-pub-bg">
                  <span className="text-body font-medium text-pub-text">{d.title}</span>
                  <span className="text-caption text-pub-text-3">{live ? "Read" : "Being finalized"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
