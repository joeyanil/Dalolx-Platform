import type { Metadata } from "next";
import { Mail } from "lucide-react";
import { COPY } from "@/content/copy";
import { IntakeForm } from "@/components/marketing/IntakeForm";
import { PageHero } from "@/components/marketing/PageHero";
import { sanitizeBrief } from "@/lib/public-content";
import { getContactEmails } from "@/lib/site";

export const metadata: Metadata = {
  title: COPY.contact.seoTitle,
  description: COPY.contact.seoDescription,
  alternates: { canonical: "/contact" },
};


export default async function ContactPage({ searchParams }: { searchParams: Promise<{ brief?: string }> }) {
  const { brief } = await searchParams;
  return (
    <>
      <PageHero title={COPY.contact.hero.title} lead={COPY.contact.hero.lead} />
      <div className="mx-auto grid max-w-6xl gap-12 px-6 py-14 sm:py-20 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <h2 className="text-h3 font-semibold text-pub-text">{COPY.contact.nextStepsHeading}</h2>
          <ol className="mt-5 space-y-4">
            {COPY.contact.nextSteps.map((s, i) => (
              <li key={s} className="flex gap-4 text-body text-pub-text-2">
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-pub-action text-caption font-bold text-pub-on-action">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          <p className="mt-8 text-body-sm text-pub-text-3">{COPY.contact.emailPrompt}</p>
          <ul className="mt-1">
            {getContactEmails().map((email) => (
              <li key={email}>
                <a href={`mailto:${email}`} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-body font-medium text-pub-text hover:text-pub-accent-text">
                  <Mail className="h-4 w-4" aria-hidden="true" /> {email}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <IntakeForm initialBrief={sanitizeBrief(brief)} />
      </div>
    </>
  );
}
