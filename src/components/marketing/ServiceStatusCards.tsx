import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { COPY } from "@/content/copy";
import { SERVICE_STATUS_META, type ServiceStatus } from "@/lib/public-content";
import type { PublicService } from "@/server/public/content";
import { cn } from "@/lib/cn";
import { Reveal } from "./Reveal";
import { ServiceStatusMarker } from "./ServiceStatusPill";
import { SplitHeading } from "./SplitHeading";

// Left, centre, right on a wide screen: the centre card (what can be started today) sits a little higher. On a phone it comes first.
const COLUMNS: { status: ServiceStatus; order: string }[] = [
  { status: "available", order: "md:order-2" },
  { status: "company_capability", order: "md:order-1" },
  { status: "coming_soon", order: "md:order-3" },
];

/**
 * Three cards, one per state, filled from the real catalogue: nothing here is written by hand, so it can never disagree with the
 * Services page. Hidden while the catalogue is empty.
 */
export function ServiceStatusCards({ services }: { services: PublicService[] }) {
  if (services.length === 0) return null;
  const c = COPY.home.status;
  return (
    <section aria-labelledby="service-status" data-tone="paper" className="bg-pub-bg py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-6">
        <Reveal className="max-w-2xl">
          <SplitHeading as="h2" id="service-status" className="text-3xl font-black leading-tight tracking-tight text-pub-text sm:text-5xl">{c.heading}</SplitHeading>
          <p data-reveal className="mt-5 text-body text-pub-text-2">{c.lead}</p>
        </Reveal>

        <Reveal as="ul" className="mt-12 grid gap-5 md:grid-cols-3 md:items-start">
          {COLUMNS.map(({ status, order }) => {
            const list = services.filter((s) => s.status === status);
            const lifted = status === "available";
            return (
              <li key={status} data-reveal className={cn(order, lifted && "md:-mt-5")}>
                <div className={cn(
                  "h-full rounded-3xl border bg-pub-surface p-6 sm:p-7",
                  lifted ? "border-pub-accent/60 shadow-[0_30px_60px_-30px_rgba(242,107,69,0.35)]" : "border-pub-border-strong",
                )}>
                  <h3 className="flex items-center gap-2.5 text-h4 font-semibold text-pub-text">
                    <ServiceStatusMarker status={status} className="h-3.5 w-3.5" />
                    {SERVICE_STATUS_META[status].label}
                    <span className="ml-auto text-body-sm font-normal tabular-nums text-pub-text-3">{list.length}</span>
                  </h3>
                  <p className="mt-2 text-body-sm text-pub-text-2">{SERVICE_STATUS_META[status].blurb}</p>
                  {list.length === 0 ? (
                    <p className="mt-6 text-body-sm text-pub-text-3">{c.emptyColumn}</p>
                  ) : (
                    <ul className="mt-6 flex flex-col divide-y divide-pub-border border-t border-pub-border">
                      {list.slice(0, 6).map((s) => (
                        <li key={s.id}>
                          <Link href={`/services/${s.slug}`} className="group flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-2.5 text-body-sm font-medium text-pub-text hover:text-pub-accent-text">
                            {s.name}
                            <ArrowUpRight className="h-4 w-4 shrink-0 opacity-0 transition duration-200 group-hover:opacity-100" aria-hidden="true" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            );
          })}
        </Reveal>

        <div className="mt-10">
          <Link href="/services" className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-body-sm font-semibold text-pub-accent-text hover:underline">
            {c.browse} <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
