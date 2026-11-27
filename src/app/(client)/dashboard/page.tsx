import Link from "next/link";
import { ArrowRight, Bell, CreditCard, FileSignature, FileText, FolderKanban, MessageSquare, PackageCheck, Plus, Receipt } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { listConversationSummaries } from "@/server/messaging/list-conversations";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { ChecklistCard, type ChecklistStep } from "@/components/dashboard/ui/ChecklistCard";
import { KpiCard } from "@/components/dashboard/ui/KpiCard";
import { ProgressBar } from "@/components/dashboard/ui/ProgressBar";
import { SectionHeader } from "@/components/dashboard/ui/SectionHeader";
import { greetingFor } from "@/lib/greeting";
import { Reveal } from "@/components/dashboard/ui/Reveal";
import { NEXT_ACTION, formatMoney, relativeDays, statusLabel, statusTone } from "@/lib/project-status";

interface PendingAction { key: string; icon: typeof FileText; title: string; description: string; href: string; cta: string }

const ACTIVE = new Set(["submitted", "under_review", "consultation", "quote_sent", "awaiting_approval", "approved", "deposit_pending", "in_progress", "milestone_review", "revision_requested", "milestone_approved", "on_hold", "disputed"]);


// 18_UI_SCREEN_SPEC.md §4 (Dashboard Home): active project cards, pending actions, unread message count. Rebuilt as the client's
// "what do I do next" page: a first-run checklist, four numbers that each answer one question, the things waiting on THEM
// (with a button for each), every active project with real progress, and what is due next.
export default async function ClientDashboardHome() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [
    { data: projects, error: projectsError },
    { data: quotes, error: quotesError },
    { data: contractVersions, error: contractsError },
    { data: milestones, error: milestonesError },
    { data: rejected, error: paymentsError },
    { data: invoices },
    { data: verified },
    { data: profile },
  ] = await Promise.all([
    supabase.from("projects").select("id, title, status, updated_at, created_at").order("updated_at", { ascending: false }),
    supabase.from("quotes").select("id, project_id, status, projects(title)").eq("status", "sent"),
    supabase.from("contract_versions").select("id, state, contracts(project_id, projects(title))").eq("state", "sent"),
    supabase.from("milestones").select("id, title, project_id, amount, sequence, status, client_response, delivered_at, projects(title)").order("sequence", { ascending: true }),
    // payments belong to an ORGANIZATION (there is no payments.project_id column); asking for one made this whole page fail.
    supabase.from("payments").select("id, method, amount, currency, rejected_reason").eq("status", "rejected"),
    supabase.from("invoices").select("id, project_id, amount, currency, status, due_at, projects(title)").in("status", ["issued", "partially_paid"]).order("due_at", { ascending: true }),
    supabase.from("payments").select("id").eq("status", "verified").limit(1),
    user ? supabase.from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  // Pending-action detection depends on every one of these; a silent failure would show "nothing needs you" when something does.
  if (projectsError || quotesError || contractsError || milestonesError || paymentsError) throw new Error("Could not load your dashboard.");

  const conversations = user ? await listConversationSummaries(supabase, user.id) : [];
  const unreadMessages = conversations.reduce((sum, c) => sum + c.unreadCount, 0);
  const { data: unreadRows } = await supabase.from("notifications").select("id").is("read_at", null).limit(100);
  const unreadNotifications = unreadRows?.length ?? 0;

  const awaitingMilestones = (milestones ?? []).filter((m) => ["delivered", "milestone_review"].includes(m.status) && (m.client_response == null || m.client_response === "pending"));
  const titleOf = (x: unknown) => (x as { title: string } | null)?.title ?? "Project";

  const actions: PendingAction[] = [
    ...(quotes ?? []).map((q) => ({ key: `quote-${q.id}`, icon: FileText, title: "A quote is ready for your review", description: titleOf(q.projects), href: `/dashboard/projects/${q.project_id}`, cta: "Review quote" })),
    ...(contractVersions ?? []).map((cv) => {
      const contract = cv.contracts as unknown as { project_id: string; projects: { title: string } | null } | null;
      return { key: `contract-${cv.id}`, icon: FileSignature, title: "A contract is waiting for your acceptance", description: contract?.projects?.title ?? "Project", href: `/dashboard/projects/${contract?.project_id}`, cta: "Read contract" };
    }),
    ...awaitingMilestones.map((m) => ({ key: `milestone-${m.id}`, icon: PackageCheck, title: `Milestone delivered: ${m.title}`, description: titleOf(m.projects), href: `/dashboard/projects/${m.project_id}/milestones`, cta: "Review" })),
    ...(invoices ?? []).map((i) => ({
      key: `invoice-${i.id}`, icon: Receipt, title: `Invoice of ${formatMoney(Number(i.amount), i.currency)} to pay`,
      description: `${titleOf(i.projects)}${i.due_at ? ` · due ${relativeDays(i.due_at)}` : ""}`, href: "/dashboard/payments", cta: "Pay",
    })),
    ...(rejected ?? []).map((p) => ({ key: `payment-${p.id}`, icon: CreditCard, title: "A payment was rejected", description: `${p.currency} ${p.amount} via ${p.method}${p.rejected_reason ? `: ${p.rejected_reason}` : ". Open Payments to resubmit."}`, href: "/dashboard/payments", cta: "Resubmit" })),
  ];

  const all = projects ?? [];
  const active = all.filter((p) => ACTIVE.has(p.status));
  const progressOf = (projectId: string) => {
    const ms = (milestones ?? []).filter((m) => m.project_id === projectId);
    return { total: ms.length, done: ms.filter((m) => m.status === "approved").length };
  };
  const dueByCurrency = new Map<string, number>();
  for (const i of invoices ?? []) dueByCurrency.set(i.currency, (dueByCurrency.get(i.currency) ?? 0) + Number(i.amount));
  const dueText = dueByCurrency.size === 0 ? "Nothing due" : [...dueByCurrency.entries()].map(([c, a]) => formatMoney(a, c)).join(" + ");
  const upcoming = (milestones ?? []).filter((m) => !["approved"].includes(m.status) && all.some((p) => p.id === m.project_id && ACTIVE.has(p.status))).slice(0, 4);

  const hasProjects = all.length > 0;
  const steps: ChecklistStep[] = [
    { label: "Add your phone number", hint: "So the team can reach you quickly about your project.", href: "/dashboard/settings", done: Boolean(profile?.phone), cta: "Open settings" },
    { label: "Send your first request", hint: "Tell us what you want to build. A person reads every brief.", href: "/dashboard/projects/new", done: hasProjects, cta: "Start a request" },
    { label: "Review and accept your quote", hint: "You'll see the price, scope and deliverables before any work starts.", href: "/dashboard/projects", done: all.some((p) => !["submitted", "under_review", "consultation", "quote_sent", "awaiting_approval", "cancelled"].includes(p.status)), cta: "See your projects" },
    { label: "Pay the first invoice", hint: "Send the payment and upload your proof; the team verifies it.", href: "/dashboard/payments", done: (verified?.length ?? 0) > 0, cta: "Go to payments" },
  ];

  const name = (profile?.full_name ?? "").split(" ")[0];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const intro = !hasProjects
    ? "Welcome to Dalolx. Tell us what you want to build and a person will read it."
    : actions.length > 0
      ? `${plural(active.length, "project is", "projects are")} moving. ${plural(actions.length, "thing needs", "things need")} you, and the first one is right below.`
      : active.length > 0
        ? `${plural(active.length, "project is", "projects are")} moving and nothing is waiting on you. We'll tell you the moment that changes.`
        : "Your earlier work is all wrapped up. Start another request whenever you're ready.";
  const [lead, ...rest] = actions;

  return (
    <div className="clay-stagger flex flex-col gap-8">
      <PageHeader title={`${greetingFor(new Date().getHours())}${name ? `, ${name}` : ""}`} description={intro} />

      {!hasProjects && <ChecklistCard title="Getting started" steps={steps} />}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Active projects" value={active.length} icon={<FolderKanban className="h-5 w-5" />} href="/dashboard/projects" />
        <KpiCard label="Waiting on you" value={actions.length} hint={actions.length ? "Listed just below" : "All caught up"} href={actions.length ? "#needs-you-section" : undefined} icon={<PackageCheck className="h-5 w-5" />} tone={actions.length ? "attention" : "default"} />
        <KpiCard label="Amount due" value={<span className="text-h3">{dueText}</span>} icon={<Receipt className="h-5 w-5" />} href="/dashboard/payments" />
        <KpiCard label="Unread messages" value={unreadMessages} hint={unreadNotifications === 1 ? "1 new alert" : `${unreadNotifications} new alerts`} icon={<MessageSquare className="h-5 w-5" />} href="/dashboard/messages" />
      </div>

      <section id="needs-you-section" aria-labelledby="needs-you" className="scroll-mt-24">
        <SectionHeader title="Needs your attention" />
        <h2 id="needs-you" className="sr-only">Needs your attention</h2>
        {actions.length === 0 ? (
          hasProjects ? (
            <EmptyState icon={<Bell className="h-6 w-6" />} title="Nothing needs your attention right now" description="You're all caught up. A new quote, milestone, invoice or contract will appear here the moment it needs you." />
          ) : (
            <EmptyState
              icon={<FolderKanban className="h-6 w-6" />}
              title="No projects yet"
              description="Send us a short brief. If it's a fit, you get a quote and a contract before any work starts."
              action={<Link href="/dashboard/projects/new" className="clay-accent clay-press inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-6 text-body-sm font-semibold"><Plus className="h-4 w-4" aria-hidden="true" />Start a request</Link>}
            />
          )
        ) : (
          <div className="flex flex-col gap-3">
            {lead && (() => {
              const Icon = lead.icon;
              return (
                <Link href={lead.href} className="clay clay-lift group relative flex flex-col gap-4 overflow-hidden p-5 sm:flex-row sm:items-center sm:p-6">
                  <span aria-hidden="true" className="clay-accent dash-ping relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl"><Icon className="h-6 w-6" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-caption font-semibold text-dash-accent">Do this first</span>
                    <span className="mt-0.5 block text-h4 font-bold text-dash-text [text-wrap:balance]">{lead.title}</span>
                    <span className="mt-0.5 block truncate text-body-sm text-dash-text-2">{lead.description}</span>
                  </span>
                  <span className="clay-accent clay-press inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 self-start rounded-full px-6 text-body-sm font-semibold sm:self-center">
                    {lead.cta}<ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </Link>
              );
            })()}
            {rest.length > 0 && <p className="mt-2 text-caption font-semibold text-dash-text-3">Also waiting</p>}
            <ul className="clay-stagger flex flex-col gap-3">
              {rest.map((a) => {
                const Icon = a.icon;
                return (
                  <li key={a.key}>
                    <Link href={a.href} className="clay clay-lift group flex items-center gap-4 p-4">
                      <span aria-hidden="true" className="clay-well grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-dash-accent"><Icon className="h-5 w-5" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body-sm font-semibold text-dash-text">{a.title}</span>
                        <span className="block truncate text-caption text-dash-text-2">{a.description}</span>
                      </span>
                      <span className="hidden shrink-0 items-center gap-1.5 text-body-sm font-semibold text-dash-accent sm:inline-flex">{a.cta}<ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" /></span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-dash-text-3 sm:hidden" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {hasProjects && <ChecklistCard title="Getting started" steps={steps} />}

      {hasProjects && (
        <Reveal className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section aria-label="Your projects" className="min-w-0">
            <SectionHeader title="Your projects" href="/dashboard/projects" />
            <ul className="flex flex-col gap-3">
              {all.slice(0, 4).map((p) => {
                const { done, total } = progressOf(p.id);
                return (
                  <li key={p.id}>
                    <Link href={`/dashboard/projects/${p.id}`} className="clay clay-lift block p-4 sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-body font-semibold text-dash-text">{p.title}</p>
                          <p className="truncate text-caption text-dash-text-2">{NEXT_ACTION[p.status] ?? ""}</p>
                        </div>
                        <StatusBadge label={statusLabel(p.status)} tone={statusTone(p.status)} />
                      </div>
                      {total > 0 && (
                        <div className="mt-4">
                          <ProgressBar value={(done / total) * 100} label={`${p.title}: ${done} of ${total} milestones approved`} size="sm" />
                          <p className="mt-1.5 text-caption tabular-nums text-dash-text-3">{done === total ? "Every milestone is signed off" : `${done} of ${total} milestones signed off`}</p>
                        </div>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-label="Coming up" className="min-w-0">
            <SectionHeader title="Coming up" hint="Milestones still ahead" />
            {upcoming.length === 0 ? (
              <p className="clay-well p-5 text-body-sm text-dash-text-2">Nothing scheduled yet. Milestones show up here once your contract is signed.</p>
            ) : (
              <ol className="clay divide-y divide-dash-line/60 p-2">
                {upcoming.map((m) => (
                  <li key={m.id}>
                    <Link href={`/dashboard/projects/${m.project_id}/milestones`} className="flex items-center gap-3 rounded-2xl p-3 hover:bg-dash-soft/60">
                      <span aria-hidden="true" className="clay-well grid h-9 w-9 shrink-0 place-items-center rounded-full text-caption font-bold tabular-nums text-dash-text-2">{m.sequence}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body-sm font-semibold text-dash-text">{m.title}</span>
                        <span className="block truncate text-caption text-dash-text-3">{titleOf(m.projects)}</span>
                      </span>
                      <StatusBadge label={m.status === "milestone_review" ? "To review" : m.status === "in_progress" ? "In progress" : "Upcoming"} tone={m.status === "milestone_review" ? "warning" : m.status === "in_progress" ? "success" : "neutral"} />
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </Reveal>
      )}
    </div>
  );
}
