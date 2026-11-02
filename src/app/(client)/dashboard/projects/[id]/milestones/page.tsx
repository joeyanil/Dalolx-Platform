import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { MilestoneResponseActions } from "@/components/dashboard/MilestoneResponseActions";
import { DownloadFileButton } from "@/components/dashboard/DownloadFileButton";

const MILESTONE_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  pending: "neutral",
  in_progress: "info",
  delivered: "warning",
  milestone_review: "warning",
  approved: "success",
  revision_requested: "warning",
  disputed: "error",
};

// 09_DASHBOARD_UI_SPEC.md §2: Milestones is its own route
// (`/dashboard/projects/:id/milestones`) with its own loading/empty/error
// states — separate from (but linked to and from) the project detail
// page's own inline milestones section, e.g. so a notification can deep
// link straight to "review this milestone" without the rest of the
// project workspace.
export default async function ClientMilestonesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();

  const [{ data: project }, { data: milestones, error }] = await Promise.all([
    supabase.from("projects").select("id, title").eq("id", id).maybeSingle(),
    supabase
      .from("milestones")
      .select("id, title, amount, sequence, status, client_response, delivered_at, first_review_deadline, milestone_deliverables(file_id, description)")
      .eq("project_id", id)
      .order("sequence"),
  ]);

  if (!project) notFound();
  if (error) throw new Error("Could not load milestones for this project.");

  return (
    <div className="flex flex-col gap-8">
      <Link href={`/dashboard/projects/${id}`} className="inline-flex w-fit items-center gap-1.5 text-body-sm font-medium text-text-secondary hover:text-text-primary dark:text-text-secondary-dark dark:hover:text-text-primary-dark">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to {project.title}
      </Link>
      <PageHeader title="Milestones" description={project.title} />

      {!milestones || milestones.length === 0 ? (
        <EmptyState title="No milestones defined yet" description="These appear once your quote is accepted and a contract is in place." />
      ) : (
        <div className="divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
          {milestones.map((m) => {
            const deliverables = (m.milestone_deliverables as unknown as Array<{ file_id: string | null; description: string | null }> | null) ?? [];
            return (
              <div key={m.id} className="flex flex-col gap-3 py-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">{m.sequence}. {m.title}</p>
                    <p className="text-caption text-text-tertiary">
                      {Number(m.amount).toLocaleString(undefined, { style: "currency", currency: "USD" })}
                      {m.first_review_deadline && m.status === "delivered" && (
                        <> · respond by {new Date(m.first_review_deadline).toLocaleDateString()}</>
                      )}
                    </p>
                  </div>
                  <StatusBadge label={m.status.replace(/_/g, " ")} tone={MILESTONE_TONE[m.status] ?? "neutral"} />
                </div>

                {deliverables.length > 0 && (
                  <div className="flex flex-col gap-1.5 rounded-md bg-background px-3 py-2 dark:bg-surface-dark-raised">
                    {deliverables.map((d, i) => (
                      <div key={i}>
                        {d.file_id && <DownloadFileButton fileId={d.file_id} label={d.description || `Deliverable ${i + 1}`} />}
                      </div>
                    ))}
                  </div>
                )}

                {m.status === "delivered" && (
                  <div className="flex justify-end">
                    <MilestoneResponseActions milestoneId={m.id} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
