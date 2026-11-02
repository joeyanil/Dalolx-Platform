import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { PermissionDenied } from "@/components/foundations/PermissionDenied";
import { CaseStudyForm } from "@/components/dashboard/CaseStudyForm";

export default async function NewCaseStudyPage() {
  const supabase = await createServerSupabaseClient();
  const { data: isFounder } = await supabase.rpc("fn_is_founder_or_owner");
  if (isFounder !== true) return <PermissionDenied message="Only a founder or the owner can create case studies." />;
  const { data: projects, error } = await supabase.from("projects").select("id, title").eq("status", "completed").order("title");
  if (error) throw new Error("Could not load projects.");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="New case study" description="Create it first, then add images on the next screen." />
      <CaseStudyForm completedProjects={projects ?? []} />
    </div>
  );
}
