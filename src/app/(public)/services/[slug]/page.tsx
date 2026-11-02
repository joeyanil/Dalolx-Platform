import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { COPY, fill } from "@/content/copy";
import { CtaSection } from "@/components/marketing/CtaSection";
import { JsonLd } from "@/components/marketing/JsonLd";
import { PageHero } from "@/components/marketing/PageHero";
import { ServiceStatusPill } from "@/components/marketing/ServiceStatusPill";
import { isSecurityService, metaDescription, SERVICE_STATUS_META, toParagraphs } from "@/lib/public-content";
import { absoluteUrl } from "@/lib/site";
import { getServiceBySlug } from "@/server/public/content";

export const revalidate = 300;
type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const service = await getServiceBySlug(slug);
  if (!service) return { title: "Service not found", robots: { index: false } };
  return {
    title: service.name,
    description: metaDescription(service.description, `${service.name} from Dalolx.`),
    alternates: { canonical: `/services/${service.slug}` },
  };
}

export default async function ServiceDetailPage({ params }: Params) {
  const { slug } = await params;
  const service = await getServiceBySlug(slug);
  if (!service) notFound();

  const security = isSecurityService(service);
  const meta = SERVICE_STATUS_META[service.status];

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Service",
          name: service.name,
          description: service.description ?? undefined,
          provider: { "@type": "Organization", name: "Dalolx", url: absoluteUrl("/") },
          url: absoluteUrl(`/services/${service.slug}`),
        }}
      />
      <PageHero eyebrow={service.categoryName ?? COPY.services.detail.fallbackEyebrow} title={service.name}>
        <div className="flex flex-wrap items-center gap-3">
          <ServiceStatusPill status={service.status} />
          <span className="text-sm text-[#AAB4CC]">{meta.blurb}</span>
        </div>
      </PageHero>

      <div className="mx-auto max-w-3xl px-6 py-14 sm:py-20">
        <Link href="/services" className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-body-sm font-medium text-pub-text-2 hover:text-pub-text">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All services
        </Link>

        <div className="mt-6 space-y-5">
          {toParagraphs(service.description).map((p, i) => (
            <p key={i} className="text-body leading-relaxed text-pub-text-2">{p}</p>
          ))}
          {!service.description && <p className="text-body text-pub-text-2">{COPY.services.detail.noDescription}</p>}
        </div>

        {service.technologies.length > 0 && (
          <div className="mt-10">
            <h2 className="text-h4 font-semibold text-pub-text">{COPY.services.detail.technologiesHeading}</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {service.technologies.map((t) => (
                <li key={t.id} className="rounded-full border border-pub-border bg-pub-surface px-3 py-1.5 text-body-sm text-pub-text-2">{t.name}</li>
              ))}
            </ul>
          </div>
        )}

        {security && (
          <aside aria-label={COPY.services.detail.securityNotice.title} className="mt-10 flex gap-4 rounded-2xl border border-pub-accent/40 bg-pub-surface p-6">
            <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-pub-accent" aria-hidden="true" />
            <div>
              <h2 className="text-h4 font-semibold text-pub-text">{COPY.services.detail.securityNotice.title}</h2>
              <p className="mt-2 text-body-sm leading-relaxed text-pub-text-2">
                {COPY.services.detail.securityNotice.body}
              </p>
            </div>
          </aside>
        )}

        <div className="mt-12">
          {service.status === "coming_soon" ? (
            <p className="rounded-xl border border-dashed border-pub-border-strong p-5 text-body-sm text-pub-text-2">{COPY.services.detail.comingSoonNote}</p>
          ) : null}
          <Link
            href={`/contact?brief=${encodeURIComponent(fill(COPY.services.detail.briefPrefill, { name: service.name }))}`}
            className="mt-4 inline-flex min-h-[52px] cursor-pointer items-center rounded-full bg-pub-action px-7 text-body font-semibold text-pub-on-action transition-colors hover:bg-pub-action-hover"
          >
            {service.status === "coming_soon" ? COPY.services.detail.comingSoonCta : fill(COPY.services.detail.startCta, { name: service.name })}
          </Link>
        </div>
      </div>
      <CtaSection />
    </>
  );
}
