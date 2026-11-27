import Link from "next/link";
import { ArrowUpRight, FolderKanban, Plus } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { ProgressBar } from "@/components/dashboard/ui/ProgressBar";
import { cn } from "@/lib/cn";
import { NEXT_ACTION, relativeDays, statusLabel, statusTone } from "@/lib/project-status";

const DONE = new Set(["completed", "closed", "cancelled"]);
// Statuses where the next move belongs to the client: these cards get a quiet "needs you" marker.
const NEEDS_YOU = new Set(["quote_sent", "awaiting_approval", "deposit_pending", "milestone_review"]);
const EMPTY_VIEW: Record<string, string> = {
  active: "Nothing is in progress right now. Finished work lives under Finished.",
  done: "No finished projects yet. When one wraps up, it moves here with its files and invoices.",
  all: "Nothing here yet.",
};
const VIEWS = [
  { key: "active", label: "Active" },
  { key: "done", label: "Finished" },
  { key: "all", label: "All" },
] as const;

export default async function ClientProjectsListPage({ searchParams }: { searchParams?: Promise<{ view?: string }> } = {}) {
  const supabase = await createServerSupabaseClient();
  const [{ data: projects, error }, { data: milestones }] = await Promise.all([
    supabase.from("projects").select("id, title, status, created_at, updated_at").order("updated_at", { ascending: false }),
    supabase.from("milestones").select("project_id, status"),
  ]);
  if (error) throw new Error("Could not load your projects.");

  const all = projects ?? [];
  const requested = (await searchParams)?.view;
  const activeCount = all.filter((p) => !DONE.has(p.status)).length;
  // Default to the active projects, unless there are none (then show everything rather than an empty list).
  const view = requested === "done" || requested === "all" || requested === "active" ? requested : activeCount > 0 ? "active" : "all";
  const shown = view === "all" ? all : view === "active" ? all.filter((p) => !DONE.has(p.status)) : all.filter((p) => DONE.has(p.status));
  const counts = { active: activeCount, done: all.length - activeCount, all: all.length };
  const progress = (id: string) => {
    const ms = (milestones ?? []).filter((m) => m.project_id === id);
    return { total: ms.length, done: ms.filter((m) => m.status === "approved").length };
  };

  const waiting = all.filter((p) => NEEDS_YOU.has(p.status)).length;
  const cta = "clay-accent clay-press inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-6 text-body-sm font-semibold";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Projects"
        description={all.length === 0 ? "Your requests will live here, each with its own timeline." : waiting > 0 ? `${waiting} ${waiting === 1 ? "project is" : "projects are"} waiting on a decision from you.` : "Everything you've asked us to build, and where each one stands."}
        actions={<Link href="/dashboard/projects/new" className={cta}><Plus className="h-4 w-4" aria-hidden="true" /> Submit new request</Link>}
      />

      {all.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-6 w-6" />}
          title="No projects yet"
          description="Tell us what you want to build. A person reads it, asks anything that's unclear, and sends a quote once the idea is clear."
          action={<Link href="/dashboard/projects/new" className={cta}>Send your first request</Link>}
        />
      ) : (
        <>
          <nav aria-label="Filter projects" className="clay-well inline-flex w-fit gap-1 p-1.5">
            {VIEWS.map((v) => (
              <Link
                key={v.key}
                href={`/dashboard/projects?view=${v.key}`}
                aria-current={view === v.key ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-[40px] items-center gap-2 rounded-full px-4 text-body-sm font-semibold transition-colors",
                  view === v.key ? "clay-accent" : "text-dash-text-2 hover:text-dash-text",
                )}
              >
                {v.label}
                <span className={cn("rounded-full px-2 text-caption tabular-nums", view === v.key ? "bg-black/15" : "bg-dash-soft")}>{counts[v.key]}</span>
              </Link>
            ))}
          </nav>

          {shown.length === 0 ? (
            <p className="clay-well p-6 text-center text-body-sm text-dash-text-2">{EMPTY_VIEW[view]}</p>
          ) : (
            <ul className="clay-stagger grid gap-4 sm:grid-cols-2">
              {shown.map((p) => {
                const { done, total } = progress(p.id);
                return (
                  <li key={p.id} className="min-w-0">
                    <Link href={`/dashboard/projects/${p.id}`} className="clay clay-lift group flex h-full flex-col gap-3 p-5">
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="min-w-0 truncate text-h4 font-semibold text-dash-text">{p.title}</h2>
                        <StatusBadge label={statusLabel(p.status)} tone={statusTone(p.status)} />
                      </div>
                      <p className="flex items-center gap-2 text-body-sm text-dash-text-2">
                        {NEEDS_YOU.has(p.status) && <span className="dash-ping relative inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-dash-accent"><span className="sr-only">Needs you: </span></span>}
                        {NEXT_ACTION[p.status] ?? "-"}
                      </p>
                      {total > 0 && (
                        <div>
                          <ProgressBar size="sm" value={(done / total) * 100} label={`${p.title}: ${done} of ${total} milestones approved`} />
                          <p className="mt-1.5 text-caption tabular-nums text-dash-text-3">{done === total ? "Every milestone is signed off" : `${done} of ${total} milestones signed off`}</p>
                        </div>
                      )}
                      <p className="mt-auto flex items-center justify-between text-caption text-dash-text-3">Last activity {relativeDays(p.updated_at ?? p.created_at)}<ArrowUpRight className="h-4 w-4 text-dash-text-3 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-dash-accent" aria-hidden="true" /></p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
