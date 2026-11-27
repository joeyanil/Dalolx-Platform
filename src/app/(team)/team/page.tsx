import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckSquare, ClipboardList, FolderKanban, Wallet } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { ChecklistCard, type ChecklistStep } from "@/components/dashboard/ui/ChecklistCard";
import { KpiCard } from "@/components/dashboard/ui/KpiCard";
import { PipelineBar, type PipelineSegment } from "@/components/dashboard/ui/PipelineBar";
import { SectionHeader } from "@/components/dashboard/ui/SectionHeader";
import { greetingFor } from "@/lib/greeting";
import { Reveal } from "@/components/dashboard/ui/Reveal";
import { relativeDays, statusLabel, statusTone } from "@/lib/project-status";

// Master Spec §8.2: Overview = operational snapshot: pending requests, active projects, pending payments, open disputes, recent
// activity. Rebuilt around "what needs me first": the four numbers link to the queue, the pipeline shows where everything is,
// and the lists below are the next things to open.
export default async function TeamOverviewPage() {
  const supabase = await createServerSupabaseClient();

  const [
    { count: pendingRequests }, { count: activeProjects }, { count: pendingPayments }, { count: openDisputes },
    { data: recentProjects, error: projectsError }, { data: allStatuses }, { data: requests }, { data: payments },
  ] = await Promise.all([
    supabase.from("projects").select("id", { count: "exact", head: true }).in("status", ["submitted", "under_review"]),
    supabase.from("projects").select("id", { count: "exact", head: true }).eq("status", "in_progress"),
    supabase.from("payments").select("id", { count: "exact", head: true }).eq("status", "submitted"),
    supabase.from("disputes").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("projects").select("id, title, status, updated_at, organizations(name)").order("updated_at", { ascending: false }).limit(6),
    supabase.from("projects").select("status").limit(1000),
    supabase.from("projects").select("id, title, created_at, organizations(name)").in("status", ["submitted", "under_review"]).order("created_at", { ascending: true }).limit(5),
    supabase.from("payments").select("id, amount, currency, method, submitted_at, organizations(name)").eq("status", "submitted").order("submitted_at", { ascending: true }).limit(5),
  ]);
  if (projectsError) throw new Error("Could not load the team overview.");

  // First-run guide, from facts the database holds about this person (never guessed).
  const { data: { user } } = await supabase.auth.getUser();
  const [{ data: profile }, { data: membership }, { data: myTasks }] = user ? await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    supabase.from("project_members").select("project_id").eq("user_id", user.id).limit(1),
    supabase.from("project_tasks").select("id, title, status, due_date, project_id, projects(title)").eq("assignee_id", user.id).neq("status", "done").order("due_date", { ascending: true, nullsFirst: false }).limit(5),
  ]) : [{ data: null }, { data: null }, { data: null }];
  const today = new Date().toISOString().slice(0, 10);
  const overdue = (myTasks ?? []).filter((t) => t.due_date && t.due_date < today).length;
  const firstName = (profile?.display_name ?? "").split(" ")[0];
  const nPending = pendingRequests ?? 0;
  const nPay = pendingPayments ?? 0;
  const nDis = openDisputes ?? 0;
  const focus = [
    nDis > 0 ? `${nDis} open ${nDis === 1 ? "dispute" : "disputes"}` : null,
    nPending > 0 ? `${nPending} new ${nPending === 1 ? "request" : "requests"}` : null,
    nPay > 0 ? `${nPay} ${nPay === 1 ? "payment" : "payments"} to verify` : null,
    overdue > 0 ? `${overdue} of your tasks ${overdue === 1 ? "is" : "are"} overdue` : null,
  ].filter(Boolean) as string[];
  const intro = focus.length === 0
    ? "The queues are clear. A good moment to move a project forward or tidy a task."
    : `Waiting on someone: ${focus.join(", ").replace(/, ([^,]*)$/, " and $1")}.`;
  const steps: ChecklistStep[] = [
    { label: "Set your display name", hint: "It is what clients and teammates see.", href: "/team/settings", done: Boolean(profile?.display_name), cta: "Open settings" },
    { label: "Get onto a project", hint: "Ask a founder to assign you, or open a project you were invited to.", href: "/team/projects", done: (membership ?? []).length > 0, cta: "See projects" },
    { label: "Pick up a task", hint: "Tasks assigned to you show on the board.", href: "/team/tasks", done: (myTasks ?? []).length > 0, cta: "Open tasks" },
  ];

  const count = (statuses: string[]) => (allStatuses ?? []).filter((r) => statuses.includes(r.status)).length;
  const pipeline: PipelineSegment[] = [
    { key: "request", label: "Requests", count: count(["submitted", "under_review", "consultation"]), tone: "info" },
    { key: "quote", label: "Quotes", count: count(["quote_sent", "awaiting_approval", "approved", "deposit_pending"]), tone: "warning" },
    { key: "build", label: "In build", count: count(["in_progress", "milestone_review", "revision_requested", "milestone_approved"]), tone: "success" },
    { key: "hold", label: "On hold / dispute", count: count(["on_hold", "disputed"]), tone: "error" },
    { key: "done", label: "Done", count: count(["completed", "closed"]), tone: "neutral" },
  ];
  const orgName = (x: unknown) => (x as { name: string } | null)?.name ?? "Client";

  return (
    <div className="clay-stagger flex flex-col gap-8">
      <PageHeader title={`${greetingFor(new Date().getHours())}${firstName ? `, ${firstName}` : ""}`} description={intro} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Pending requests" value={pendingRequests ?? 0} icon={<ClipboardList className="h-5 w-5" />} href="/team/requests" tone={(pendingRequests ?? 0) > 0 ? "attention" : "default"} />
        <KpiCard label="Active projects" value={activeProjects ?? 0} icon={<FolderKanban className="h-5 w-5" />} href="/team/projects?status=in_progress" />
        <KpiCard label="Payments awaiting review" value={pendingPayments ?? 0} icon={<Wallet className="h-5 w-5" />} href="/team/payments" tone={(pendingPayments ?? 0) > 0 ? "attention" : "default"} />
        <KpiCard label="Open disputes" value={openDisputes ?? 0} icon={<AlertTriangle className="h-5 w-5" />} href="/team/projects?status=disputed" tone={(openDisputes ?? 0) > 0 ? "attention" : "default"} />
      </div>

      <Reveal><section aria-label="Pipeline" className="clay p-5 sm:p-6">
        <SectionHeader title="Pipeline" hint="Every project, by stage" href="/team/projects" linkLabel="Open projects" />
        <PipelineBar segments={pipeline} label="Projects by stage" />
      </section></Reveal>

      {(myTasks ?? []).length > 0 && (
        <section aria-label="Your tasks">
          <SectionHeader title="Your tasks" hint={overdue > 0 ? `${overdue} overdue` : "Soonest due first"} href="/team/tasks" linkLabel="Open the board" />
          <ul className="clay clay-stagger divide-y divide-dash-line/60 p-2">
            {(myTasks ?? []).map((t) => {
              const late = Boolean(t.due_date && t.due_date < today);
              const proj = (Array.isArray(t.projects) ? t.projects[0] : t.projects) as { title: string } | null;
              return (
                <li key={t.id}>
                  <Link href={`/team/projects/${t.project_id}`} className="group flex items-center gap-3 rounded-2xl p-3 transition-colors hover:bg-dash-soft/60">
                    <CheckSquare className={`h-5 w-5 shrink-0 ${late ? "text-dash-crit" : "text-dash-text-3"}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1"><span className="block truncate text-body-sm font-semibold text-dash-text">{t.title}</span><span className="block truncate text-caption text-dash-text-2">{proj?.title ?? "Project"}{t.due_date ? `, due ${relativeDays(t.due_date)}` : ", no due date"}</span></span>
                    {late && <span className="shrink-0 text-caption font-semibold text-dash-crit">Overdue</span>}
                    <ArrowRight className="h-4 w-4 shrink-0 text-dash-text-3 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Reveal className="grid gap-8 lg:grid-cols-2">
        <section aria-label="Requests waiting">
          <SectionHeader title="Requests waiting" hint="Oldest first" href="/team/requests" />
          {(requests ?? []).length === 0 ? (
            <EmptyState icon={<ClipboardList className="h-6 w-6" />} title="No requests waiting" description="You're ahead of the queue. A new client request shows up here the moment it's sent." />
          ) : (
            <ul className="clay divide-y divide-dash-line/60 p-2">
              {(requests ?? []).map((r) => (
                <li key={r.id}>
                  <Link href={`/team/projects/${r.id}`} className="flex items-center gap-3 rounded-2xl p-3 hover:bg-dash-soft/60">
                    <span className="min-w-0 flex-1"><span className="block truncate text-body-sm font-semibold text-dash-text">{r.title}</span><span className="block truncate text-caption text-dash-text-2">{orgName(r.organizations)}, sent {relativeDays(r.created_at)}</span></span>
                    <ArrowRight className="h-4 w-4 text-dash-text-3" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Payments waiting">
          <SectionHeader title="Payments to verify" hint="Oldest first" href="/team/payments" />
          {(payments ?? []).length === 0 ? (
            <EmptyState icon={<Wallet className="h-6 w-6" />} title="No payments waiting" description="Nothing to verify. When a client sends proof of payment, it lands here." />
          ) : (
            <ul className="clay divide-y divide-dash-line/60 p-2">
              {(payments ?? []).map((p) => (
                <li key={p.id}>
                  <Link href="/team/payments" className="flex items-center gap-3 rounded-2xl p-3 hover:bg-dash-soft/60">
                    <span className="min-w-0 flex-1"><span className="block truncate text-body-sm font-semibold tabular-nums text-dash-text">{p.currency} {Number(p.amount).toLocaleString()}</span><span className="block truncate text-caption text-dash-text-2">{orgName(p.organizations)}, {p.method.replace(/_/g, " ")}, {relativeDays(p.submitted_at)}</span></span>
                    <ArrowRight className="h-4 w-4 text-dash-text-3" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </Reveal>

      <Reveal><section aria-label="Recent activity">
        <SectionHeader title="Recently updated" href="/team/projects" />
        {(recentProjects ?? []).length === 0 ? (
          <EmptyState icon={<FolderKanban className="h-6 w-6" />} title="No projects yet" description="The first client request will start the list. Until then there is nothing to chase." />
        ) : (
          <ul className="clay divide-y divide-dash-line/60 p-2">
            {(recentProjects ?? []).map((p) => (
              <li key={p.id}>
                <Link href={`/team/projects/${p.id}`} className="flex items-center gap-3 rounded-2xl p-3 hover:bg-dash-soft/60">
                  <span className="min-w-0 flex-1"><span className="block truncate text-body-sm font-semibold text-dash-text">{p.title}</span><span className="block truncate text-caption text-dash-text-2">{orgName(p.organizations)}, updated {relativeDays(p.updated_at)}</span></span>
                  <StatusBadge label={statusLabel(p.status)} tone={statusTone(p.status)} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section></Reveal>

      <ChecklistCard title="Getting started" steps={steps} />
    </div>
  );
}
