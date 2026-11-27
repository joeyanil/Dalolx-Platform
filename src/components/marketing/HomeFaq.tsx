import { Plus } from "lucide-react";
import { COPY } from "@/content/copy";
import { JsonLd } from "./JsonLd";
import { Reveal } from "./Reveal";
import { SplitHeading } from "./SplitHeading";

/** Plain questions with plain answers, as native disclosure elements: they work without scripts, with the keyboard, and in print. */
export function HomeFaq() {
  const { heading, items } = COPY.home.faq;
  return (
    <section aria-labelledby="faq" data-tone="sage" className="bg-pub-bg py-20 sm:py-28">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })) }} />
      <div className="mx-auto grid max-w-6xl gap-10 px-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
        <Reveal>
          <SplitHeading as="h2" id="faq" className="text-3xl font-black leading-tight tracking-tight text-pub-text sm:text-5xl">{heading}</SplitHeading>
        </Reveal>
        <Reveal as="div" className="divide-y divide-pub-border border-y border-pub-border">
          {items.map((item) => (
            <details key={item.q} data-reveal className="group py-1">
              <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-body font-semibold text-pub-text marker:content-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pub-accent [&::-webkit-details-marker]:hidden">
                {item.q}
                <Plus aria-hidden="true" className="h-5 w-5 shrink-0 text-pub-accent transition-transform duration-200 group-open:rotate-45" />
              </summary>
              <p className="max-w-xl pb-4 text-body text-pub-text-2">{item.a}</p>
            </details>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
