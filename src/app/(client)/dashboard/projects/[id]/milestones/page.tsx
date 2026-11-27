import { notFound } from "next/navigation";
import { Check, Clock } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { MilestoneResponseActions } from "@/components/dashboard/MilestoneResponseActions";
import { DownloadFileButton } from "@/components/dashboard/DownloadFileButton";
import { ProgressBar } from "@/components/dashboard/ui/ProgressBar";
import { cn } from "@/lib/cn";
import { formatDate, formatMoney, relativeDays } from "@/lib/project-status";

const MILESTONE_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  pending: "neutral", in_progress: "info", delivered: "warning", milestone_review: "warning", approved: "success", revision_requested: "warning", disputed: "error",
};
const MILESTONE_LABEL: Record<string, string> = {
  pending: "Upcoming", in_progress: "In progress", delivered: "Ready for your review", milestone_review: "Ready for your review", approved: "Approved", revision_requested: "Changes requested", disputed: "In dispute",
};

// 09_DASHBOARD_UI_SPEC.md §2: Milestones is its own route (`/dashboard/projects/:id/milestones`) with its own loading/empty/error
// states, so a notification can deep-link straight to "review this milestone". Shown as a path from first to last: what is done,
// what needs the client now (with the buttons right there), and what is still ahead.
export default async function ClientMilestonesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();

  const [{ data: project }, { data: milestones, error }, { data: quotes }] = await Promise.all([
    supabase.from("projects").select("id, title").eq("id", id).maybeSingle(),
    supabase
      .from("milestones")
      .select("id, title, amount, sequence, status, client_response, delivered_at, first_review_deadline, milestone_deliverables(file_id, description)")
      .eq("project_id", id)
      .order("sequence"),
    // Milestone rows carry an amount but no currency: it is the currency of the project's quote.
    supabase.from("quotes").select("quote_versions(currency, version_number)").eq("project_id", id),
  ]);

  if (!project) notFound();
  if (error) throw new Error("Could not load milestones for this project.");

  const versions = ((quotes?.[0]?.quote_versions as unknown as { currency: string; version_number: number }[] | undefined) ?? []).slice().sort((a, b) => b.version_number - a.version_number);
  const currency = versions[0]?.currency;
  const list = milestones ?? [];
  const approved = list.filter((m) => m.status === "approved").length;
  const needsYou = list.filter((m) => m.status === "delivered" || m.status === "milestone_review");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader back={{ href: `/dashboard/projects/${id}`, label: project.title }} title="Milestones" description={list.length === 0 ? "How your project will be broken into reviewable steps." : approved === list.length ? "Every milestone is signed off. The work is complete." : needsYou.length > 0 ? "One is ready for your review. Take a look, then approve it or ask for changes." : "Each milestone is reviewed and approved by you before it counts as done."} />

      {list.length === 0 ? (
        <EmptyState title="No milestones defined yet" description="After you accept the quote and the contract, we split the work into milestones here. You approve each one before it is counted as done." />
      ) : (
        <>
          <section aria-label="Progress" className="clay p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-body font-semibold text-dash-text">{approved} of {list.length} milestones signed off</p>
              {needsYou.length > 0 && <p className="text-body-sm font-semibold text-dash-warn">{needsYou.length === 1 ? "1 is" : `${needsYou.length} are`} waiting for you</p>}
            </div>
            <ProgressBar className="mt-3" size="sm" value={(approved / list.length) * 100} label={`${approved} of ${list.length} milestones approved`} />
          </section>

          <ol className="clay-stagger flex flex-col">
            {list.map((m, i) => {
              const deliverables = (m.milestone_deliverables as unknown as Array<{ file_id: string | null; description: string | null }> | null) ?? [];
              const done = m.status === "approved";
              const now = m.status === "delivered" || m.status === "milestone_review";
              const last = i === list.length - 1;
              return (
                <li key={m.id} className="relative flex gap-4 pb-6 last:pb-0">
                  {!last && <span aria-hidden="true" className={cn("absolute left-[19px] top-10 h-[calc(100%-2.5rem)] w-[3px] rounded-full", done ? "bg-dash-accent" : "bg-dash-line")} />}
                  <span aria-hidden="true" className={cn("relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full text-body-sm font-bold", done ? "bg-dash-accent text-dash-accent-ink" : now ? "clay-accent" : "clay-well text-dash-text-3")}>
                    {done ? <Check className="h-5 w-5" strokeWidth={3} /> : m.sequence}
                  </span>
                  <div className={cn("min-w-0 flex-1 p-4 sm:p-5", now ? "clay ring-2 ring-dash-warn/40" : "clay clay-soft")}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-body font-semibold text-dash-text">{m.title}</h2>
                        <p className="mt-0.5 text-caption text-dash-text-3">
                          {currency ? formatMoney(Number(m.amount), currency) : `${Number(m.amount).toLocaleString()}`}
                          {m.delivered_at && <>, delivered {formatDate(m.delivered_at)}</>}
                        </p>
                      </div>
                      <StatusBadge label={MILESTONE_LABEL[m.status] ?? m.status.replace(/_/g, " ")} tone={MILESTONE_TONE[m.status] ?? "neutral"} />
                    </div>

                    {m.first_review_deadline && now && (
                      <p className="mt-3 inline-flex items-center gap-2 rounded-xl bg-dash-warn/10 px-3 py-2 text-body-sm text-dash-text">
                        <Clock className="h-4 w-4 text-dash-warn" aria-hidden="true" /> Please respond by {formatDate(m.first_review_deadline)} ({relativeDays(m.first_review_deadline)})
                      </p>
                    )}

                    {deliverables.length > 0 && (
                      <div className="clay-well mt-4 flex flex-col gap-1.5 px-3 py-2.5">
                        <p className="text-caption font-semibold text-dash-text-3">Deliverables</p>
                        {deliverables.map((d, k) => (
                          <div key={k}>{d.file_id && <DownloadFileButton fileId={d.file_id} label={d.description || `Deliverable ${k + 1}`} />}</div>
                        ))}
                      </div>
                    )}

                    {now && (
                      <div className="mt-4 flex justify-end">
                        <MilestoneResponseActions milestoneId={m.id} />
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
