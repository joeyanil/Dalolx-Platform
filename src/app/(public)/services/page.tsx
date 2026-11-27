import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageHero } from "@/components/marketing/PageHero";
import { CtaSection } from "@/components/marketing/CtaSection";
import { Reveal } from "@/components/marketing/Reveal";
import { ServiceStatusMarker, ServiceStatusPill } from "@/components/marketing/ServiceStatusPill";
import { COPY } from "@/content/copy";
import { isSecurityService, SERVICE_STATUS_META, type ServiceStatus } from "@/lib/public-content";
import { getServiceCategories, getServices, type PublicService } from "@/server/public/content";

export const revalidate = 300;
export const metadata: Metadata = {
  title: COPY.services.seoTitle,
  description: COPY.services.seoDescription,
  alternates: { canonical: "/services" },
};

const STATUSES: ServiceStatus[] = ["available", "company_capability", "coming_soon"];

/** One line per service, one column per state: the honest overview of what can be started today. */
function AtAGlance({ services }: { services: PublicService[] }) {
  return (
    <>
      {/* Wide screens: a table, so the three states line up and can be compared down the page. */}
      <table className="hidden w-full border-collapse text-left sm:table">
        <caption className="sr-only">{COPY.services.glance.caption}</caption>
        <thead>
          <tr className="border-b border-pub-border-strong align-bottom">
            <th scope="col" className="w-[34%] pb-4 pr-4 text-body-sm font-semibold text-pub-text-2">{COPY.services.glance.serviceColumn}</th>
            {STATUSES.map((st) => (
              <th key={st} scope="col" className="pb-4 pr-4 align-bottom font-normal">
                <span className="flex items-center gap-2 text-body-sm font-semibold text-pub-text">
                  <ServiceStatusMarker status={st} />
                  {SERVICE_STATUS_META[st].label}
                </span>
                <span className="mt-1 block max-w-[17rem] text-caption leading-snug text-pub-text-3">{SERVICE_STATUS_META[st].blurb}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {services.map((s) => (
            <tr key={s.id} className="group border-b border-pub-border transition-colors hover:bg-pub-surface/70">
              <th scope="row" className="py-4 pr-4 font-normal">
                <Link href={`/services/${s.slug}`} className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-body font-semibold text-pub-text group-hover:text-pub-accent-text">
                  {s.name}
                  <ArrowUpRight className="h-4 w-4 -translate-x-1 opacity-0 transition duration-200 group-hover:translate-x-0 group-hover:opacity-100" aria-hidden="true" />
                </Link>
              </th>
              {STATUSES.map((st) => (
                <td key={st} className="py-4 pr-4">
                  {s.status === st && (
                    <>
                      <ServiceStatusMarker status={st} className="h-3.5 w-3.5" />
                      <span className="sr-only">{SERVICE_STATUS_META[st].label}</span>
                    </>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Phones: three columns would be squeezed, so each service becomes one row with its state beside it. */}
      <ul className="divide-y divide-pub-border border-y border-pub-border sm:hidden" aria-label={COPY.services.glance.caption}>
        {services.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-3.5">
            <Link href={`/services/${s.slug}`} className="min-h-[44px] flex-1 cursor-pointer content-center text-body font-semibold text-pub-text">
              {s.name}
            </Link>
            <ServiceStatusPill status={s.status} tone="light" />
          </li>
        ))}
      </ul>
    </>
  );
}

function ServiceEntry({ s }: { s: PublicService }) {
  return (
    <li data-reveal className="py-6 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <Link href={`/services/${s.slug}`} className="group inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-h4 font-semibold text-pub-text hover:text-pub-accent-text">
          {s.name}
          <ArrowUpRight className="h-4 w-4 opacity-60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
        </Link>
        <ServiceStatusPill status={s.status} tone="light" />
      </div>
      {s.description && <p className="mt-2 max-w-xl text-body-sm text-pub-text-2">{s.description}</p>}
      <p className="mt-2 text-caption text-pub-text-3">{SERVICE_STATUS_META[s.status].blurb}</p>
      {isSecurityService(s) && <p className="mt-2 max-w-xl text-caption text-pub-text-2">{COPY.services.securityNote}</p>}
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
  // Services whose category row is missing must not vanish from the page.
  const known = new Set(grouped.flatMap((g) => g.items.map((s) => s.id)));
  const loose = services.filter((s) => !known.has(s.id));
  const ordered = [...grouped.flatMap((g) => g.items), ...loose];

  return (
    <>
      <PageHero title={COPY.services.hero.title} lead={COPY.services.hero.lead} />

      {ordered.length === 0 ? (
        <div className="mx-auto max-w-4xl px-6 py-16 sm:py-20">
          <div className="rounded-2xl border border-pub-border bg-pub-surface p-8 text-center">
            <h2 className="text-h3 font-semibold text-pub-text">{COPY.services.empty.heading}</h2>
            <p className="mx-auto mt-3 max-w-md text-body text-pub-text-2">{COPY.services.empty.body}</p>
            <Link href="/contact" className="mt-6 inline-flex min-h-[48px] cursor-pointer items-center rounded-full bg-pub-action px-6 text-body font-medium text-pub-on-action hover:bg-pub-action-hover">{COPY.services.empty.button}</Link>
          </div>
        </div>
      ) : (
        <>
          <section className="mx-auto max-w-6xl px-6 pt-14 sm:pt-20">
            <Reveal>
              <div data-reveal>
                <AtAGlance services={ordered} />
              </div>
            </Reveal>
          </section>

          <section className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
            <div className="divide-y divide-pub-border border-t border-pub-border">
              {grouped.map(({ category, items }) => (
                <div key={category.id} className="grid gap-6 py-10 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14 md:py-14">
                  <div className="md:sticky md:top-28 md:self-start">
                    <h2 className="text-h3 font-bold text-pub-text">{category.name}</h2>
                    {category.description && <p className="mt-2 max-w-xs text-body-sm text-pub-text-2">{category.description}</p>}
                  </div>
                  <Reveal as="ul" className="divide-y divide-pub-border">
                    {items.map((s) => <ServiceEntry key={s.id} s={s} />)}
                  </Reveal>
                </div>
              ))}
              {loose.length > 0 && (
                <div className="py-10 md:py-14">
                  <Reveal as="ul" className="divide-y divide-pub-border">
                    {loose.map((s) => <ServiceEntry key={s.id} s={s} />)}
                  </Reveal>
                </div>
              )}
            </div>
          </section>
        </>
      )}

      <CtaSection heading={COPY.services.cta.heading} body={COPY.services.cta.body} />
    </>
  );
}
