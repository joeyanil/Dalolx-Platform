import Link from "next/link";
import { FileText, FileSignature, PackageCheck, CreditCard, MessageSquare, Bell, ArrowRight, FolderKanban } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { listConversationSummaries } from "@/server/messaging/list-conversations";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";

const STATUS_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  in_progress: "success", milestone_review: "warning", quote_sent: "warning",
  on_hold: "warning", disputed: "error", completed: "success",
};

interface PendingAction {
  key: string;
  icon: typeof FileText;
  title: string;
  description: string;
  href: string;
}

// 18_UI_SCREEN_SPEC.md §4 (Dashboard Home): "Active project cards, pending
// actions (e.g. milestone awaiting your review), unread message count" — a
// distinct at-a-glance summary, not the full project list (that's
// /dashboard/projects). This route previously *was* the full project list
// with no separate home; splitting it out is this phase's fix.
export default async function ClientDashboardHome() {
  const supabase = await createServerSupabaseClient();

  const [
    { data: projects, error: projectsError },
    { data: quotes, error: quotesError },
    { data: contractVersions, error: contractsError },
    { data: milestones, error: milestonesError },
    { data: payments, error: paymentsError },
    { data: notifications },
  ] = await Promise.all([
    supabase.from("projects").select("id, title, status, updated_at, created_at").order("updated_at", { ascending: false }),
    supabase.from("quotes").select("id, project_id, status, projects(title)").eq("status", "sent"),
    supabase
      .from("contract_versions")
      .select("id, state, contracts(project_id, projects(title))")
      .eq("state", "sent"),
    supabase
      .from("milestones")
      .select("id, title, project_id, status, projects(title)")
      .eq("status", "delivered")
      .eq("client_response", "pending"),
    // payments belong to an ORGANIZATION (there is no payments.project_id column); asking for one made this whole page fail.
    supabase.from("payments").select("id, method, amount, currency, rejected_reason").eq("status", "rejected"),
    supabase.from("notifications").select("id, title, body, link, read_at, created_at").order("created_at", { ascending: false }).limit(5),
  ]);

  // Pending-action detection depends on every one of these; a silent failure
  // would show "Nothing needs your attention" when something does.
  if (projectsError || quotesError || contractsError || milestonesError || paymentsError) {
    throw new Error("Could not load your dashboard.");
  }

  const { data: { user } } = await supabase.auth.getUser();
  const conversations = user ? await listConversationSummaries(supabase, user.id) : [];
  const unreadMessages = conversations.reduce((sum, c) => sum + c.unreadCount, 0);

  const actions: PendingAction[] = [
    ...(quotes ?? []).map((q) => ({
      key: `quote-${q.id}`,
      icon: FileText,
      title: "A quote is ready for your review",
      description: (q.projects as unknown as { title: string } | null)?.title ?? "Project",
      href: `/dashboard/projects/${q.project_id}`,
    })),
    ...(contractVersions ?? []).map((cv) => {
      const contract = cv.contracts as unknown as { project_id: string; projects: { title: string } | null } | null;
      return {
        key: `contract-${cv.id}`,
        icon: FileSignature,
        title: "A contract is waiting for your acceptance",
        description: contract?.projects?.title ?? "Project",
        href: `/dashboard/projects/${contract?.project_id}`,
      };
    }),
    ...(milestones ?? []).map((m) => ({
      key: `milestone-${m.id}`,
      icon: PackageCheck,
      title: `Milestone delivered: ${m.title}`,
      description: (m.projects as unknown as { title: string } | null)?.title ?? "Project",
      href: `/dashboard/projects/${m.project_id}/milestones`,
    })),
    ...(payments ?? []).map((p) => ({
      key: `payment-${p.id}`,
      icon: CreditCard,
      title: "A payment was rejected",
      description: `${p.currency} ${p.amount} via ${p.method}${p.rejected_reason ? `: ${p.rejected_reason}` : ". Open Payments to resubmit."}`,
      href: `/dashboard/payments`,
    })),
  ];

  const hasProjects = (projects?.length ?? 0) > 0;
  const recentProjects = (projects ?? []).slice(0, 4);
  const unreadNotifications = (notifications ?? []).filter((n) => !n.read_at);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Dashboard" description="An at-a-glance view of what needs you next." />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-3">
          <FolderKanban className="h-5 w-5 text-text-tertiary" aria-hidden="true" />
          <div>
            <p className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">{projects?.length ?? 0}</p>
            <p className="text-caption text-text-tertiary">Projects</p>
          </div>
        </Card>
        <Link href="/dashboard/messages">
          <Card className="flex items-center gap-3 transition-colors hover:border-border-strong dark:hover:border-border-strong-dark">
            <MessageSquare className="h-5 w-5 text-text-tertiary" aria-hidden="true" />
            <div>
              <p className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">{unreadMessages}</p>
              <p className="text-caption text-text-tertiary">Unread messages</p>
            </div>
          </Card>
        </Link>
        <Link href="/dashboard/notifications">
          <Card className="flex items-center gap-3 transition-colors hover:border-border-strong dark:hover:border-border-strong-dark">
            <Bell className="h-5 w-5 text-text-tertiary" aria-hidden="true" />
            <div>
              <p className="text-h3 font-semibold text-text-primary dark:text-text-primary-dark">{unreadNotifications.length}</p>
              <p className="text-caption text-text-tertiary">Unread notifications</p>
            </div>
          </Card>
        </Link>
      </div>

      <div>
        <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Needs your attention</h2>
        {actions.length === 0 ? (
          <div className="mt-4">
            {hasProjects ? (
              <EmptyState title="Nothing needs your attention right now" description="You're all caught up. New quotes, milestones, or contracts will show up here." />
            ) : (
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
            )}
          </div>
        ) : (
          <div className="mt-4 flex flex-col gap-3">
            {actions.map((a) => {
              const Icon = a.icon;
              return (
                <Link key={a.key} href={a.href}>
                  <Card className="flex items-center gap-4 transition-colors hover:border-border-strong dark:hover:border-border-strong-dark">
                    <Icon className="h-5 w-5 shrink-0 text-accent-text dark:text-accent-text-dark" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{a.title}</p>
                      <p className="truncate text-caption text-text-tertiary">{a.description}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-text-tertiary" aria-hidden="true" />
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {hasProjects && (
        <div>
          <div className="flex items-center justify-between">
            <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Your projects</h2>
            <Link href="/dashboard/projects" className="text-body-sm font-medium text-accent-text hover:underline dark:text-accent-text-dark">
              View all
            </Link>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {recentProjects.map((p) => (
              <Link key={p.id} href={`/dashboard/projects/${p.id}`}>
                <Card className="flex items-center justify-between gap-3 transition-colors hover:border-border-strong dark:hover:border-border-strong-dark">
                  <span className="truncate text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{p.title}</span>
                  <StatusBadge label={p.status.replace(/_/g, " ")} tone={STATUS_TONE[p.status] ?? "neutral"} />
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
