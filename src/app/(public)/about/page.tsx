import type { Metadata } from "next";
import { COPY } from "@/content/copy";
import { CtaSection } from "@/components/marketing/CtaSection";
import { PageHero } from "@/components/marketing/PageHero";
import { Reveal } from "@/components/marketing/Reveal";
import { TeamStack } from "@/components/marketing/TeamStack";
import { FOUNDERS } from "@/content/founders";
import { getTeam, type PublicTeamMember } from "@/server/public/content";

export const revalidate = 300;
export const metadata: Metadata = {
  title: COPY.about.seoTitle,
  description: COPY.about.seoDescription,
  alternates: { canonical: "/about" },
};


export default async function AboutPage() {
  const dbTeam = await getTeam();
  const founders: PublicTeamMember[] = FOUNDERS.map((f, i) => ({ id: `founder-${i}`, name: f.name, title: f.title, bio: f.bio ?? null, ...(f.photo ? { photo: f.photo } : {}), ...(f.department ? { department: f.department } : {}), ...(f.leads ? { leads: f.leads } : {}), ...(f.icon ? { icon: f.icon } : {}) }));
  const team = dbTeam.length > 0 ? dbTeam : founders;
  return (
    <>
      <PageHero title={COPY.about.hero.title} lead={COPY.about.hero.lead} />
      <section aria-label="How we work" className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
        <Reveal as="ul" className="divide-y divide-pub-border border-y border-pub-border">
          {COPY.about.principles.map((p) => (
            <li key={p.title} data-reveal className="grid gap-3 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14 md:py-10">
              <h2 className="text-h3 font-bold text-pub-text">{p.title}</h2>
              <p className="max-w-xl text-body leading-relaxed text-pub-text-2">{p.body}</p>
            </li>
          ))}
        </Reveal>
      </section>

      {team.length > 0 && (
        <section aria-labelledby="team" className="overflow-hidden bg-[#16161A] py-20 text-[#F6F4EF] sm:py-28">
          <div className="mx-auto max-w-6xl px-6">
            <h2 id="team" className="text-3xl font-black tracking-tight sm:text-5xl">{COPY.about.teamHeading}</h2>
            <div className="mt-12">
              <TeamStack team={team} />
            </div>
          </div>
        </section>
      )}
      <CtaSection />
    </>
  );
}
