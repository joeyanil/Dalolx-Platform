import Link from "next/link";
import { FolderKanban, Plus } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";

const STATUS_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  submitted: "info",
  under_review: "info",
  consultation: "info",
  quote_sent: "warning",
  awaiting_approval: "warning",
  approved: "info",
  deposit_pending: "warning",
  in_progress: "success",
  milestone_review: "warning",
  revision_requested: "warning",
  milestone_approved: "success",
  on_hold: "warning",
  disputed: "error",
  completed: "success",
  closed: "neutral",
  cancelled: "neutral",
};

// 09_DASHBOARD_UI_SPEC.md §2: "next action needed" per project — a short,
// client-facing nudge derived from status, not a duplicate of the badge.
const NEXT_ACTION: Record<string, string> = {
  submitted: "Waiting on the team to review your request",
  under_review: "Waiting on the team to review your request",
  consultation: "A consultation is being scheduled",
  quote_sent: "A quote is ready — review and respond",
  awaiting_approval: "Waiting on team approval",
  approved: "A contract is being prepared",
  deposit_pending: "Deposit payment needed to begin work",
  in_progress: "Work is underway",
  milestone_review: "A milestone is ready for your review",
  revision_requested: "Revisions requested — waiting on the team",
  milestone_approved: "Work continues on the next milestone",
  on_hold: "This project is on hold",
  disputed: "A dispute is open on this project",
  completed: "This project is complete",
  closed: "This project is closed",
  cancelled: "This project was cancelled",
};

export default async function ClientProjectsListPage() {
  const supabase = await createServerSupabaseClient();
  const { data: projects, error } = await supabase
    .from("projects")
    .select("id, title, status, created_at, updated_at")
    .order("updated_at", { ascending: false });

  if (error) throw new Error("Could not load your projects.");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Projects"
        actions={
          <Link
            href="/dashboard/projects/new"
            className="inline-flex h-9 items-center gap-2 rounded-md bg-action px-3 text-body-sm font-medium text-background hover:bg-action-hover dark:bg-action-dark dark:text-action-active dark:hover:bg-action-dark-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Submit new request
          </Link>
        }
      />

      {!projects || projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-6 w-6" />}
          title="No projects yet"
          description="Submit your first request and the team will follow up."
          action={
            <Link
              href="/dashboard/projects/new"
              className="inline-flex h-9 items-center rounded-md bg-action px-4 text-body-sm font-medium text-background hover:bg-action-hover dark:bg-action-dark dark:text-action-active dark:hover:bg-action-dark-hover"
            >
              Submit new request
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {projects.map((p) => (
            <Link key={p.id} href={`/dashboard/projects/${p.id}`}>
              <Card className="flex h-full flex-col gap-3 transition-colors hover:border-border-strong dark:hover:border-border-strong-dark">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">{p.title}</h2>
                  <StatusBadge label={p.status.replace(/_/g, " ")} tone={STATUS_TONE[p.status] ?? "neutral"} />
                </div>
                <p className="text-body-sm text-text-secondary dark:text-text-secondary-dark">
                  {NEXT_ACTION[p.status] ?? "—"}
                </p>
                <p className="mt-auto text-caption text-text-tertiary">
                  Last activity {new Date(p.updated_at ?? p.created_at).toLocaleDateString()}
                </p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
