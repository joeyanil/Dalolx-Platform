import Link from "next/link";
import { ClipboardList, FolderKanban, Wallet, AlertTriangle, ArrowRight } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";

const STATUS_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  submitted: "info", under_review: "info", consultation: "info", quote_sent: "warning",
  in_progress: "success", milestone_review: "warning", on_hold: "warning",
  disputed: "error", completed: "success",
};

// Master Spec §8.2: "Overview | Operational snapshot | Pending requests,
// active projects, pending payments, open disputes, recent activity" —
// previously /team *was* the full Projects list (now at /team/projects)
// with no separate operational-snapshot page at all.
export default async function TeamOverviewPage() {
  const supabase = await createServerSupabaseClient();

  const [
    { count: pendingRequests },
    { count: activeProjects },
    { count: pendingPayments },
    { count: openDisputes },
    { data: recentProjects, error: projectsError },
  ] = await Promise.all([
    supabase.from("projects").select("id", { count: "exact", head: true }).in("status", ["submitted", "under_review"]),
    supabase.from("projects").select("id", { count: "exact", head: true }).eq("status", "in_progress"),
    supabase.from("payments").select("id", { count: "exact", head: true }).eq("status", "submitted"),
    supabase.from("disputes").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase
      .from("projects")
      .select("id, title, status, updated_at, organizations(name)")
      .order("updated_at", { ascending: false })
      .limit(6),
  ]);

  if (projectsError) throw new Error("Could not load the team overview.");

  const stats = [
    { label: "Pending requests", value: pendingRequests ?? 0, icon: ClipboardList, href: "/team/requests" },
    { label: "Active projects", value: activeProjects ?? 0, icon: FolderKanban, href: "/team/projects?status=in_progress" },
    { label: "Payments awaiting review", value: pendingPayments ?? 0, icon: Wallet, href: "/team/payments" },
    { label: "Open disputes", value: openDisputes ?? 0, icon: AlertTriangle, href: "/team/projects?status=disputed" },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Overview" description="Operational snapshot across every active project." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Link key={s.label} href={s.href}>
              <Card className="flex items-center gap-3 transition-colors hover:border-border-strong dark:hover:border-border-strong-dark">
                <Icon className="h-5 w-5 text-text-tertiary" aria-hidden="true" />
                <div>
                  <p className="text-h2-sm font-semibold text-text-primary dark:text-text-primary-dark">{s.value}</p>
                  <p className="text-caption text-text-tertiary">{s.label}</p>
                </div>
              </Card>
            </Link>
          );
        })}
      </div>

      <div>
        <div className="flex items-center justify-between">
          <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Recent activity</h2>
          <Link href="/team/projects" className="text-body-sm font-medium text-accent-text hover:underline dark:text-accent-text-dark">
            View all projects
          </Link>
        </div>
        {!recentProjects || recentProjects.length === 0 ? (
          <div className="mt-4">
            <EmptyState icon={<FolderKanban className="h-6 w-6" />} title="No projects yet" description="Client submissions will show up here." />
          </div>
        ) : (
          <div className="mt-4 divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
            {recentProjects.map((p) => (
              <Link key={p.id} href={`/team/projects/${p.id}`} className="flex items-center justify-between gap-4 py-4 hover:bg-background dark:hover:bg-surface-dark-raised">
                <div className="min-w-0">
                  <p className="truncate text-body font-medium text-text-primary dark:text-text-primary-dark">{p.title}</p>
                  <p className="truncate text-caption text-text-tertiary">
                    {(p.organizations as unknown as { name: string } | null)?.name ?? "—"} · updated {new Date(p.updated_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <StatusBadge label={p.status.replace(/_/g, " ")} tone={STATUS_TONE[p.status] ?? "neutral"} />
                  <ArrowRight className="h-4 w-4 text-text-tertiary" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
