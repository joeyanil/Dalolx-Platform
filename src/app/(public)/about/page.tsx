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
  const founders: PublicTeamMember[] = FOUNDERS.map((f, i) => ({ id: `founder-${i}`, name: f.name, title: f.title, bio: f.bio ?? null, ...(f.photo ? { photo: f.photo } : {}), ...(f.department ? { department: f.department } : {}), ...(f.icon ? { icon: f.icon } : {}) }));
  const team = dbTeam.length > 0 ? dbTeam : founders;
  return (
    <>
      <PageHero title={COPY.about.hero.title} lead={COPY.about.hero.lead} />
      <section aria-label="How we work" className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
        <Reveal as="ul" className="grid gap-6 md:grid-cols-3">
          {COPY.about.principles.map((p, i) => (
            <li key={p.title} data-reveal className="rounded-2xl border border-pub-border bg-pub-surface p-6">
              <span className="text-sm font-bold tracking-widest text-pub-accent">0{i + 1}</span>
              <h2 className="mt-2 text-h4 font-semibold text-pub-text">{p.title}</h2>
              <p className="mt-2 text-body-sm leading-relaxed text-pub-text-2">{p.body}</p>
            </li>
          ))}
        </Reveal>
      </section>

      {team.length > 0 && (
        <section aria-labelledby="team" className="overflow-hidden bg-[#0B0E17] py-20 text-[#F4F7FC] sm:py-28">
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
