import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageHero } from "@/components/marketing/PageHero";
import { CtaSection } from "@/components/marketing/CtaSection";
import { Reveal } from "@/components/marketing/Reveal";
import { ServiceStatusPill } from "@/components/marketing/ServiceStatusPill";
import { COPY } from "@/content/copy";
import { SERVICE_STATUS_META } from "@/lib/public-content";
import { getServiceCategories, getServices, type PublicService } from "@/server/public/content";

export const revalidate = 300;
export const metadata: Metadata = {
  title: COPY.services.seoTitle,
  description: COPY.services.seoDescription,
  alternates: { canonical: "/services" },
};

function ServiceRow({ s }: { s: PublicService }) {
  return (
    <li data-reveal className="border-t border-pub-border py-6 first:border-t-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Link href={`/services/${s.slug}`} className="group inline-flex cursor-pointer items-center gap-1.5 text-h4 font-semibold text-pub-text hover:text-pub-accent-text">
          {s.name}
          <ArrowUpRight className="h-4 w-4 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
        </Link>
        <ServiceStatusPill status={s.status} tone="light" />
      </div>
      {s.description && <p className="mt-2 max-w-2xl text-body-sm text-pub-text-2">{s.description}</p>}
      <p className="mt-2 text-caption text-pub-text-3">{SERVICE_STATUS_META[s.status].blurb}</p>
      {s.technologies.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label={`Technologies for ${s.name}`}>
          {s.technologies.map((t) => (
            <li key={t.id} className="rounded-full border border-pub-border bg-pub-surface px-3 py-1 text-caption text-pub-text-2">{t.name}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default async function ServicesPage() {
  const [categories, services] = await Promise.all([getServiceCategories(), getServices()]);
  const grouped = categories
    .map((c) => ({ category: c, items: services.filter((s) => s.categoryId === c.id) }))
    .filter((g) => g.items.length > 0);

  return (
    <>
      <PageHero title={COPY.services.hero.title} lead={COPY.services.hero.lead} />
      <div className="mx-auto max-w-4xl px-6 py-16 sm:py-20">
        {grouped.length === 0 ? (
          <div className="rounded-2xl border border-pub-border bg-pub-surface p-8 text-center">
            <h2 className="text-h3 font-semibold text-pub-text">{COPY.services.empty.heading}</h2>
            <p className="mx-auto mt-3 max-w-md text-body text-pub-text-2">{COPY.services.empty.body}</p>
            <Link href="/contact" className="mt-6 inline-flex min-h-[48px] cursor-pointer items-center rounded-full bg-pub-action px-6 text-body font-medium text-pub-on-action hover:bg-pub-action-hover">{COPY.services.empty.button}</Link>
          </div>
        ) : (
          <div className="space-y-6">
            {grouped.map(({ category, items }) => (
              <details key={category.id} open className="group rounded-2xl border border-pub-border bg-pub-surface p-6 sm:p-8">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-4 [&::-webkit-details-marker]:hidden">
                  <span>
                    <h2 className="text-h3 font-bold text-pub-text">{category.name}</h2>
                    {category.description && <span className="mt-1 block max-w-xl text-body-sm text-pub-text-2">{category.description}</span>}
                  </span>
                  <span aria-hidden="true" className="mt-1 text-2xl leading-none text-pub-accent transition-transform group-open:rotate-45">+</span>
                </summary>
                <Reveal as="ul" className="mt-4">
                  {items.map((s) => <ServiceRow key={s.id} s={s} />)}
                </Reveal>
              </details>
            ))}
          </div>
        )}
      </div>
      <CtaSection heading={COPY.services.cta.heading} body={COPY.services.cta.body} />
    </>
  );
}
