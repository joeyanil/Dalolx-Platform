import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { COPY } from "@/content/copy";
import { CtaSection } from "@/components/marketing/CtaSection";
import { JsonLd } from "@/components/marketing/JsonLd";
import { PageHero } from "@/components/marketing/PageHero";
import { metaDescription, toParagraphs } from "@/lib/public-content";
import { getPortfolioImage } from "@/content/portfolio-images";
import { absoluteUrl } from "@/lib/site";
import { getPortfolioBySlug } from "@/server/public/content";

export const revalidate = 300;
type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const project = await getPortfolioBySlug(slug);
  if (!project) return { title: "Project not found", robots: { index: false } };
  return {
    title: project.title,
    description: metaDescription(project.summary ?? project.description, `${project.title} — a Dalolx project.`),
    alternates: { canonical: `/portfolio/${project.slug}` },
  };
}

// A private (confidential) project is filtered out by both the query and RLS, so it 404s
// exactly like a slug that never existed — the URL can't be used to confirm it exists.
export default async function PortfolioDetailPage({ params }: Params) {
  const { slug } = await params;
  const project = await getPortfolioBySlug(slug);
  if (!project) notFound();
  const cover = project.media[0];
  const gallery = project.media.slice(1);
  const image = cover ? { src: cover.src, alt: cover.alt, illustrative: false } : getPortfolioImage(project.slug);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CreativeWork",
          name: project.title,
          description: project.summary ?? undefined,
          url: absoluteUrl(`/portfolio/${project.slug}`),
          dateModified: project.updatedAt,
          creator: { "@type": "Organization", name: "Dalolx" },
        }}
      />
      <PageHero eyebrow={COPY.portfolio.detail.eyebrow} title={project.title} lead={project.summary ?? undefined} />
      <article className="mx-auto max-w-3xl px-6 py-14 sm:py-20">
        <Link href="/portfolio" className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-body-sm font-medium text-pub-text-2 hover:text-pub-text">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {COPY.portfolio.detail.backLink}
        </Link>
        {image && (
          <figure className="mt-6">
            {/* eslint-disable-next-line @next/next/no-img-element -- static file from /public */}
            <img src={image.src} alt={image.alt} decoding="async" className="aspect-video w-full rounded-2xl border border-pub-border object-cover" />
            {image.illustrative && <figcaption className="mt-2 text-caption text-pub-text-3">Illustrative cover art</figcaption>}
          </figure>
        )}
        <div className="mt-6 space-y-5">
          {toParagraphs(project.description).map((p, i) => (
            <p key={i} className="text-body leading-relaxed text-pub-text-2">{p}</p>
          ))}
        </div>
        {gallery.length > 0 && (
          <ul className="mt-10 grid gap-4 sm:grid-cols-2" aria-label="Project images">
            {gallery.map((m) => (
              <li key={m.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- same-origin route, size fixed by the aspect box */}
                <img src={m.src} alt={m.alt} loading="lazy" decoding="async" className="aspect-video w-full rounded-2xl border border-pub-border object-cover" />
              </li>
            ))}
          </ul>
        )}
      </article>
      <CtaSection heading={COPY.portfolio.detail.ctaHeading} body={COPY.portfolio.detail.ctaBody} />
    </>
  );
}
