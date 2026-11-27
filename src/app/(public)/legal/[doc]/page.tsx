import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { COPY } from "@/content/copy";
import { PageHero } from "@/components/marketing/PageHero";
import { PrintButton } from "@/components/marketing/PrintButton";
import { findLegalDoc, LEGAL_DOCS, toParagraphs } from "@/lib/public-content";
import { getPublishedContent } from "@/server/public/content";

export const revalidate = 300;
type Params = { params: Promise<{ doc: string }> };

export function generateStaticParams() {
  return LEGAL_DOCS.map((d) => ({ doc: d.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { doc } = await params;
  const entry = findLegalDoc(doc);
  if (!entry) return { title: "Not found", robots: { index: false } };
  const published = await getPublishedContent(entry.key);
  return {
    title: entry.title,
    alternates: { canonical: `/legal/${entry.slug}` },
    // An unpublished placeholder has nothing worth indexing.
    robots: published ? undefined : { index: false, follow: true },
  };
}

/**
 * Renders the owner-published text from site_content (latest published version). The
 * platform deliberately does not author legal language: if a document isn't published
 * yet, the page says so plainly (Master Spec §21 — legal text is [PENDING — LEGAL]).
 * Content is rendered as text nodes, never as HTML.
 */
export default async function LegalDocPage({ params }: Params) {
  const { doc } = await params;
  const entry = findLegalDoc(doc);
  if (!entry) notFound();
  const published = await getPublishedContent(entry.key);

  return (
    <>
      <PageHero eyebrow={COPY.legal.hero.eyebrow} title={entry.title} />
      <article className="mx-auto max-w-3xl px-6 py-14 sm:py-20">
        <Link href="/legal" className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-body-sm font-medium text-pub-text-2 hover:text-pub-text">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All legal documents
        </Link>
        {published ? (
          <>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-caption text-pub-text-3">
                Version {published.version} · published {new Date(published.publishedAt).toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric" })}
              </p>
              <PrintButton />
            </div>
            <div className="mt-6 space-y-5">
              {toParagraphs(published.content).map((p, i) => (
                <p key={i} className="whitespace-pre-line text-body leading-relaxed text-pub-text-2">{p}</p>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-8 rounded-xl border border-dashed border-pub-border-strong p-6 text-body text-pub-text-2">
            {COPY.legal.notPublished}
          </p>
        )}
        <nav aria-label="Other legal documents" className="mt-14 border-t border-pub-border pt-8 print:hidden">
          <h2 className="text-h4 font-semibold text-pub-text">Other documents</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
            {LEGAL_DOCS.filter((d) => d.slug !== entry.slug).map((d) => (
              <li key={d.slug}><Link href={`/legal/${d.slug}`} className="inline-flex min-h-[44px] items-center text-body-sm font-medium text-pub-text-2 hover:text-pub-accent-text hover:underline">{d.title}</Link></li>
            ))}
          </ul>
        </nav>
      </article>
    </>
  );
}
