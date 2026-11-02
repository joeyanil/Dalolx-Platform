import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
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
        description={canModerate === true ? "What shows on the public site." : "What shows on the public site. Only founders can edit it."}
        actions={canModerate === true ? <Link href="/team/portfolio/new" className="inline-flex h-8 items-center rounded-md border border-action bg-action px-3 text-body-sm font-medium text-background hover:bg-action-hover dark:border-action-dark dark:bg-action-dark dark:text-action">New case study</Link> : undefined}
      />

      <div>
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Case studies</h2>
        {!portfolioProjects || portfolioProjects.length === 0 ? (
          <div className="mt-4"><EmptyState icon={<Images className="h-6 w-6" />} title="No case studies yet" description={canModerate === true ? "Create the first case study with the New case study button." : "Case studies will show up here once a founder adds them."} /></div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {portfolioProjects.map((p) => (
              <Card key={p.id}>
                <div className="flex items-center justify-between">
                  {canModerate === true ? (
                    <Link href={`/team/portfolio/${p.id}`} className="font-medium text-text-primary underline-offset-2 hover:underline dark:text-text-primary-dark">{p.title}</Link>
                  ) : (
                    <p className="font-medium text-text-primary dark:text-text-primary-dark">{p.title}</p>
                  )}
                  <StatusBadge label={p.visibility} tone={p.visibility === "public" ? "success" : "neutral"} />
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Testimonials</h2>
        {!testimonials || testimonials.length === 0 ? (
          <div className="mt-4"><EmptyState title="No testimonials yet" description="Feedback shared by clients on completed projects will show up here." /></div>
        ) : (
          <div className="mt-4"><TestimonialModerationList rows={testimonials as unknown as TeamTestimonial[]} canModerate={canModerate === true} /></div>
        )}
      </div>
    </div>
  );
}
