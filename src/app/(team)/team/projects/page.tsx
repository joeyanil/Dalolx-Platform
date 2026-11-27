import Link from "next/link";
import { FolderKanban } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { ProgressBar } from "@/components/dashboard/ui/ProgressBar";
import { cn } from "@/lib/cn";
import { relativeDays, statusLabel } from "@/lib/project-status";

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

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "in_progress", label: "In progress" },
  { value: "quote_sent", label: "Quote sent" },
  { value: "milestone_review", label: "Milestone review" },
  { value: "on_hold", label: "On hold" },
  { value: "disputed", label: "Disputed" },
  { value: "completed", label: "Completed" },
];

// All projects, filterable by stage and client. Counts sit on the chips so "where is everything" is answered before a click, and
// a project that has gone quiet while it should be moving is marked, so it does not get forgotten.
const QUIET_DAYS = 14;
const MOVING = new Set(["in_progress", "milestone_review", "revision_requested", "quote_sent", "deposit_pending"]);

export default async function TeamProjectsListPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; client?: string }>;
}) {
  const { status, client } = await searchParams;
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("projects")
    .select("id, title, status, created_at, updated_at, organization_id, organizations(id, name)")
    .order("created_at", { ascending: false });
  if (status) query = query.eq("status", status);
  if (client) query = query.eq("organization_id", client);

  const [{ data: projects, error }, { data: clients }] = await Promise.all([
    query,
    supabase.from("organizations").select("id, name").eq("kind", "client").order("name"),
  ]);

  if (error) throw new Error("Could not load projects.");

  // Counts per status (across every client) and milestone progress, so the page answers "where is everything" before any click.
  const [{ data: allStatuses }, { data: milestones }] = await Promise.all([
    supabase.from("projects").select("status").limit(2000),
    supabase.from("milestones").select("project_id, status"),
  ]);
  const countOf = (value: string) => (value ? (allStatuses ?? []).filter((r) => r.status === value).length : (allStatuses ?? []).length);
  const progressOf = (id: string) => {
    const ms = (milestones ?? []).filter((m) => m.project_id === id);
    return { total: ms.length, done: ms.filter((m) => m.status === "approved").length };
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Projects" description={`${(allStatuses ?? []).length} ${(allStatuses ?? []).length === 1 ? "project" : "projects"} in total${status || client ? `, ${projects?.length ?? 0} match your filter` : ""}. Pick a stage to narrow it down.`} />

      <nav aria-label="Filter by status" className="clay-well flex flex-wrap gap-1 p-1.5">
        {STATUS_FILTERS.map((f) => {
          const params = new URLSearchParams();
          if (f.value) params.set("status", f.value);
          if (client) params.set("client", client);
          const href = params.toString() ? `/team/projects?${params.toString()}` : "/team/projects";
          const active = (status ?? "") === f.value;
          return (
            <Link
              key={f.value || "all"}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn("inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-body-sm font-semibold transition-colors", active ? "clay-accent" : "text-dash-text-2 hover:text-dash-text")}
            >
              {f.label}
              <span className={cn("rounded-full px-2 text-caption tabular-nums", active ? "bg-black/15" : "bg-dash-soft")}>{countOf(f.value)}</span>
            </Link>
          );
        })}
      </nav>

      {clients && clients.length > 0 && (
        <form method="get" action="/team/projects" className="flex flex-wrap items-center gap-3">
          {status && <input type="hidden" name="status" value={status} />}
          <label htmlFor="client" className="text-body-sm font-semibold text-dash-text-2">Client</label>
          <select id="client" name="client" defaultValue={client ?? ""} className="clay-well h-11 min-w-[12rem] px-4 text-body-sm text-dash-text focus:outline-none focus:ring-2 focus:ring-dash-accent">
            <option value="">All clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button type="submit" className="clay clay-press inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-5 text-body-sm font-semibold text-dash-text">Apply</button>
          {client && <Link href={status ? `/team/projects?status=${status}` : "/team/projects"} className="text-body-sm font-semibold text-dash-accent hover:underline">Clear client</Link>}
        </form>
      )}

      {!projects || projects.length === 0 ? (
        <EmptyState icon={<FolderKanban className="h-6 w-6" />} title={status || client ? "Nothing matches those filters" : "No projects yet"} description={status || client ? "Try a different stage or client, or clear the filters to see everything." : "When a client sends their first request, it starts the list here."} action={status || client ? <Link href="/team/projects" className="clay-accent clay-press inline-flex min-h-[44px] items-center rounded-full px-6 text-body-sm font-semibold">Clear filters</Link> : undefined} />
      ) : (
        <ul className="clay-stagger grid gap-3">
          {projects.map((p) => {
            const { done, total } = progressOf(p.id);
            const quietDays = Math.floor((Date.now() - new Date(p.updated_at ?? p.created_at).getTime()) / 86_400_000);
            const quiet = MOVING.has(p.status) && quietDays >= QUIET_DAYS;
            return (
              <li key={p.id}>
                <Link href={`/team/projects/${p.id}`} className="clay clay-lift flex flex-wrap items-center gap-x-6 gap-y-3 p-4 sm:p-5">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="truncate text-body font-semibold text-dash-text">{p.title}</p>
                    <p className="truncate text-caption text-dash-text-2">{(p.organizations as unknown as { name: string } | null)?.name ?? "Client"}, started {relativeDays(p.created_at)}{quiet ? `, quiet for ${quietDays} days` : ""}</p>
                  </div>
                  {total > 0 && (
                    <div className="w-44 max-w-full">
                      <ProgressBar size="sm" value={(done / total) * 100} label={`${p.title}: ${done} of ${total} milestones approved`} />
                      <p className="mt-1 text-caption tabular-nums text-dash-text-3">{done} of {total} milestones</p>
                    </div>
                  )}
                  <span className="inline-flex items-center gap-2">{quiet && <span className="dash-ping relative h-2.5 w-2.5 rounded-full bg-dash-warn"><span className="sr-only">Has gone quiet</span></span>}<StatusBadge label={statusLabel(p.status)} tone={STATUS_TONE[p.status] ?? "neutral"} /></span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
