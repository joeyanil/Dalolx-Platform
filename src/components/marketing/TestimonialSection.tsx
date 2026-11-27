"use client";

import { Reveal } from "./Reveal";
import type { PublicTestimonial } from "@/server/public/content";

/** Only consented + public testimonials reach this component (enforced in getTestimonials). */
export function TestimonialSection({ testimonials }: { testimonials: PublicTestimonial[] }) {
  if (testimonials.length === 0) return null;
  return (
    <section aria-label="What clients say" data-tone="paper" className="border-t border-pub-border bg-pub-bg py-20">
      <Reveal className="mx-auto grid max-w-6xl gap-10 px-6 md:grid-cols-2">
        {testimonials.map((t) => (
          <figure key={t.id} data-reveal className="border-l-2 border-pub-accent pl-6">
            <blockquote className="text-h4 font-medium leading-relaxed text-pub-text">&ldquo;{t.quote}&rdquo;</blockquote>
            <figcaption className="mt-4 text-body-sm text-pub-text-3">
              {t.authorName}{t.authorTitle ? `, ${t.authorTitle}` : ""}
            </figcaption>
          </figure>
        ))}
      </Reveal>
    </section>
  );
}
