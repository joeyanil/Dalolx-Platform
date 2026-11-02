import Link from "next/link";
import { FolderKanban } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { cn } from "@/lib/cn";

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

// Master Spec §8.2: "Projects | All projects (or assigned, for future
// engineers) | Filterable by status/client/assignee." This was previously
// the entire content of /team (titled "Projects", no filters); it's moved
// to its own route now that /team is the Overview page, and gains the
// status/client filter the spec calls for.
export default async function TeamProjectsListPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; client?: string }>;
}) {
  const { status, client } = await searchParams;
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("projects")
    .select("id, title, status, created_at, organization_id, organizations(id, name)")
    .order("created_at", { ascending: false });
  if (status) query = query.eq("status", status);
  if (client) query = query.eq("organization_id", client);

  const [{ data: projects, error }, { data: clients }] = await Promise.all([
    query,
    supabase.from("organizations").select("id, name").eq("kind", "client").order("name"),
  ]);

  if (error) throw new Error("Could not load projects.");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Projects" />

      <div className="flex flex-wrap gap-2">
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
              className={cn(
                "inline-flex h-8 items-center rounded-full border px-3 text-caption font-medium",
                active
                  ? "border-action bg-action text-background dark:border-action-dark dark:bg-action-dark dark:text-action-active"
                  : "border-border-subtle text-text-secondary hover:bg-background dark:border-border-subtle-dark dark:text-text-secondary-dark dark:hover:bg-surface-dark-raised"
              )}
            >
              {f.label}
            </Link>
          );
        })}
      </div>

      {clients && clients.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-caption text-text-tertiary">Client:</span>
          <Link
            href={status ? `/team/projects?status=${status}` : "/team/projects"}
            className={cn("text-caption font-medium", !client ? "text-text-primary underline dark:text-text-primary-dark" : "text-accent-text dark:text-accent-text-dark hover:underline")}
          >
            All
          </Link>
          {clients.map((c) => {
            const params = new URLSearchParams();
            if (status) params.set("status", status);
            params.set("client", c.id);
            return (
              <Link
                key={c.id}
                href={`/team/projects?${params.toString()}`}
                className={cn("text-caption font-medium", client === c.id ? "text-text-primary underline dark:text-text-primary-dark" : "text-accent-text dark:text-accent-text-dark hover:underline")}
              >
                {c.name}
              </Link>
            );
          })}
        </div>
      )}

      {!projects || projects.length === 0 ? (
        <EmptyState icon={<FolderKanban className="h-6 w-6" />} title="No projects match" description="Try a different filter, or check back once new requests come in." />
      ) : (
        <div className="divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
          {projects.map((p) => (
            <Link key={p.id} href={`/team/projects/${p.id}`} className="flex items-center justify-between gap-4 py-4 hover:bg-background dark:hover:bg-surface-dark-raised">
              <div>
                <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">{p.title}</p>
                <p className="text-caption text-text-tertiary">{(p.organizations as unknown as { name: string } | null)?.name ?? "—"}</p>
              </div>
              <StatusBadge label={p.status.replace(/_/g, " ")} tone={STATUS_TONE[p.status] ?? "neutral"} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
