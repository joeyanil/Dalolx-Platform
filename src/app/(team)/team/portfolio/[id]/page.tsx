import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { PermissionDenied } from "@/components/foundations/PermissionDenied";
import { CaseStudyForm } from "@/components/dashboard/CaseStudyForm";
import { CaseStudyImages } from "@/components/dashboard/CaseStudyImages";
import { z } from "zod";

export default async function EditCaseStudyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const supabase = await createServerSupabaseClient();
  const { data: isFounder } = await supabase.rpc("fn_is_founder_or_owner");
  if (isFounder !== true) return <PermissionDenied message="Only a founder or the owner can edit case studies." />;

  const [{ data: study, error }, { data: projects }] = await Promise.all([
    supabase.from("portfolio_projects")
      .select("id, title, slug, summary, description, visibility, source_project_id, portfolio_media(id, alt_text, sort_order)")
      .eq("id", id).maybeSingle(),
    supabase.from("projects").select("id, title").eq("status", "completed").order("title"),
  ]);
  if (error) throw new Error("Could not load the case study.");
  if (!study) notFound();

  const images = [...(study.portfolio_media ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((m) => ({ id: m.id, alt: m.alt_text, src: `/api/public-media/${m.id}` }));
  const visibility = study.visibility === "public" ? "public" : "private";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={study.title} description={visibility === "public" ? "Live on the public website." : "Private — only founders can see it."} />
      <CaseStudyForm
        completedProjects={projects ?? []}
        initial={{ id: study.id, title: study.title, slug: study.slug, summary: study.summary, description: study.description, visibility, sourceProjectId: study.source_project_id }}
      />
      <CaseStudyImages portfolioId={study.id} images={images} isPublic={visibility === "public"} />
    </div>
  );
}
