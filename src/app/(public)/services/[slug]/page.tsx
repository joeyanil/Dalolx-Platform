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
import { getServiceBySlug, getServices } from "@/server/public/content";
import { ArrowUpRight } from "lucide-react";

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

  // Where to go next: the same category first, then the rest, so the page never ends in a dead end.
  const others = (await getServices()).filter((x) => x.slug !== service.slug);
  const related = [...others.filter((x) => x.categoryName === service.categoryName), ...others.filter((x) => x.categoryName !== service.categoryName)].slice(0, 3);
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
          <span className="text-sm text-[#B9B7B0]">{meta.blurb}</span>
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
            className="mt-4 inline-flex min-h-[52px] cursor-pointer items-center rounded-full bg-pub-action px-7 text-body font-semibold text-pub-on-action transition-[transform,background-color] duration-150 hover:-translate-y-0.5 hover:bg-pub-action-hover active:scale-95"
          >
            {service.status === "coming_soon" ? COPY.services.detail.comingSoonCta : fill(COPY.services.detail.startCta, { name: service.name })}
          </Link>
        </div>
      </div>

      <section aria-labelledby="what-next" className="mx-auto max-w-3xl px-6 pb-14 sm:pb-20">
        <h2 id="what-next" className="text-h4 font-semibold text-pub-text">What happens after you send a brief</h2>
        <ol className="mt-5 grid gap-4 sm:grid-cols-3">
          {[
            ["A person reads it", "No form bot. Someone on the team reads what you wrote and writes back."],
            ["You get a quote and a contract", "Price and scope are settled and signed before any work starts."],
            ["We build in milestones", "You review each stage in your project page and approve it or ask for changes."],
          ].map(([t, d], i) => (
            <li key={t} className="rounded-2xl border border-pub-border bg-pub-surface p-5 transition-[transform,border-color] duration-200 hover:-translate-y-1 hover:border-pub-accent">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-pub-action text-body-sm font-bold text-pub-on-action">{i + 1}</span>
              <p className="mt-3 text-body font-semibold text-pub-text">{t}</p>
              <p className="mt-1 text-body-sm leading-relaxed text-pub-text-2">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      {related.length > 0 && (
        <section aria-labelledby="more-services" className="mx-auto max-w-3xl px-6 pb-16 sm:pb-24">
          <h2 id="more-services" className="text-h4 font-semibold text-pub-text">Other services</h2>
          <ul className="mt-4 divide-y divide-pub-border border-y border-pub-border">
            {related.map((r) => (
              <li key={r.id}>
                <Link href={`/services/${r.slug}`} className="group flex min-h-[56px] cursor-pointer items-center justify-between gap-4 py-3 text-body font-semibold text-pub-text hover:text-pub-accent-text">
                  <span className="min-w-0"><span className="block truncate">{r.name}</span><span className="block truncate text-body-sm font-normal text-pub-text-3">{SERVICE_STATUS_META[r.status].label}</span></span>
                  <ArrowUpRight className="h-5 w-5 shrink-0 opacity-60 transition duration-200 group-hover:opacity-100" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <CtaSection />
    </>
  );
}
