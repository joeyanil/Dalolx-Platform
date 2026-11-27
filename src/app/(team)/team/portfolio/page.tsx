import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { SectionHeader } from "@/components/dashboard/ui/SectionHeader";
import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import Link from "next/link";
import { Images } from "lucide-react";
import { TestimonialModerationList, type TeamTestimonial } from "@/components/dashboard/TestimonialPanel";

export default async function TeamPortfolioPage() {
  const supabase = await createServerSupabaseClient();
  const [{ data: portfolioProjects, error: ppError }, { data: testimonials, error: tError }, { data: canModerate }] = await Promise.all([
    supabase.from("portfolio_projects").select("id, title, slug, visibility").order("created_at", { ascending: false }),
    supabase.from("testimonials").select("id, quote, original_quote, author_name, author_title, visibility, client_consent_given, created_at, organizations(name), projects(title)").order("created_at", { ascending: false }),
    supabase.rpc("fn_is_founder_or_owner"),
  ]);
  if (ppError || tError) throw new Error("Could not load portfolio.");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Portfolio"
        description={canModerate === true ? "Everything here can appear on the public site. Pick what you are proud of and keep the rest private." : "What shows on the public site. Only founders can edit it."}
        actions={canModerate === true ? <Link href="/team/portfolio/new" className="clay-accent clay-press inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-5 text-body-sm font-semibold">New case study</Link> : undefined}
      />

      <div>
        <SectionHeader title="Case studies" hint={portfolioProjects ? `${portfolioProjects.filter((x) => x.visibility === "public").length} public, ${portfolioProjects.filter((x) => x.visibility !== "public").length} not public` : undefined} />
        {!portfolioProjects || portfolioProjects.length === 0 ? (
          <div><EmptyState icon={<Images className="h-6 w-6" />} title="No case studies yet" description={canModerate === true ? "A case study is a finished project you can show off. Add the first one with New case study, and choose when it goes public." : "A founder adds case studies here. Once they do, you can see which ones are live."} /></div>
        ) : (
          <div className="clay-stagger grid gap-4 sm:grid-cols-2">
            {portfolioProjects.map((p) => (
              <Card key={p.id} className="clay-lift py-3 sm:py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {canModerate === true ? (
                    <Link href={`/team/portfolio/${p.id}`} className="inline-flex min-h-[44px] items-center font-medium text-dash-text underline-offset-2 hover:underline">{p.title}</Link>
                  ) : (
                    <p className="font-medium text-dash-text">{p.title}</p>
                  )}
                  <span className="inline-flex items-center gap-2">{p.visibility === "public" && p.slug && <Link href={`/portfolio/${p.slug}`} target="_blank" rel="noopener" className="inline-flex min-h-[44px] items-center text-caption font-semibold text-dash-accent hover:underline">View live</Link>}<StatusBadge label={p.visibility === "public" ? "Public" : "Not public"} tone={p.visibility === "public" ? "success" : "neutral"} /></span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <div>
        <SectionHeader title="Testimonials" />
        {!testimonials || testimonials.length === 0 ? (
          <div><EmptyState title="No testimonials yet" description="After a project is completed, the client can leave feedback. It arrives here for approval before it can ever appear on the site." /></div>
        ) : (
          <div><TestimonialModerationList rows={testimonials as unknown as TeamTestimonial[]} canModerate={canModerate === true} /></div>
        )}
      </div>
    </div>
  );
}
