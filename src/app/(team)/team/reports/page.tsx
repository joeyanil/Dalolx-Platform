import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { AlertTriangle, CheckCircle2, FolderKanban, Users, Wallet } from "lucide-react";
import { KpiCard } from "@/components/dashboard/ui/KpiCard";
import { PipelineBar, type PipelineSegment } from "@/components/dashboard/ui/PipelineBar";
import { CountUp } from "@/components/dashboard/ui/CountUp";
import { Reveal } from "@/components/dashboard/ui/Reveal";
import { ExportCsvLink } from "@/components/dashboard/ExportCsvLink";

type SupabaseServerClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;
type FromBuilder = ReturnType<SupabaseServerClient["from"]>;
type CountQuery = ReturnType<FromBuilder["select"]>;

async function count(supabase: SupabaseServerClient, table: string, filters: (q: CountQuery) => PromiseLike<{ count: number | null }>) {
  const { count } = await filters(supabase.from(table).select("id", { count: "exact", head: true }));
  return count ?? 0;
}

export default async function TeamReportsPage() {
  const supabase = await createServerSupabaseClient();

  const [{ data: verifiedPayments, error: revenueError }, totalProjects, { data: projectStatuses }, activeProjects, completedProjects, pendingPayments, openDisputes, newClientsThisMonth] = await Promise.all([
    supabase.from("payments").select("amount, currency").eq("status", "verified"),
    count(supabase, "projects", (q) => q),
    supabase.from("projects").select("status"),
    count(supabase, "projects", (q) => q.eq("status", "in_progress")),
    count(supabase, "projects", (q) => q.eq("status", "completed")),
    count(supabase, "payments", (q) => q.eq("status", "submitted")),
    count(supabase, "milestones", (q) => q.eq("status", "disputed")),
    count(supabase, "organizations", (q) => q.eq("kind", "client").gte("created_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())),
  ]);

  if (revenueError) throw new Error("Could not load reports.");

  const revenueByCurrency = new Map<string, number>();
  for (const p of verifiedPayments ?? []) {
    revenueByCurrency.set(p.currency, (revenueByCurrency.get(p.currency) ?? 0) + Number(p.amount));
  }
  const completionRate = totalProjects > 0 ? Math.round((completedProjects / totalProjects) * 100) : 0;

  const stageCount = (statuses: string[]) => (projectStatuses ?? []).filter((r) => statuses.includes(r.status as string)).length;
  const pipeline: PipelineSegment[] = [
    { key: "request", label: "Request and quote", count: stageCount(["submitted", "under_review", "quote_sent", "quote_accepted"]), tone: "neutral" },
    { key: "deposit", label: "Deposit", count: stageCount(["deposit_pending"]), tone: "warning" },
    { key: "build", label: "Building", count: stageCount(["in_progress", "milestone_review", "disputed"]), tone: "info" },
    { key: "done", label: "Completed", count: completedProjects, tone: "success" },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Reports" description={`${activeProjects} ${activeProjects === 1 ? "project is" : "projects are"} in build and ${completedProjects} ${completedProjects === 1 ? "has" : "have"} been completed so far. Export the full data any time as a CSV.`} actions={<ExportCsvLink href="/api/reports/export" />} />

      <div className="clay-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard label="Active projects" value={activeProjects} icon={<FolderKanban className="h-5 w-5" />} href="/team/projects?status=in_progress" />
        <KpiCard label="Completion rate" value={<CountUp value={completionRate} suffix="%" />} hint={`${completedProjects} of ${totalProjects} projects`} icon={<CheckCircle2 className="h-5 w-5" />} />
        <KpiCard label="Payments awaiting review" value={pendingPayments} icon={<Wallet className="h-5 w-5" />} href="/team/payments" tone={pendingPayments > 0 ? "attention" : "default"} />
        <KpiCard label="Disputed milestones" value={openDisputes} icon={<AlertTriangle className="h-5 w-5" />} tone={openDisputes > 0 ? "attention" : "default"} />
        <KpiCard label="New clients (30 days)" value={newClientsThisMonth} icon={<Users className="h-5 w-5" />} href="/team/clients" />
      </div>

      <Reveal><section className="clay p-5 sm:p-6" aria-labelledby="pipeline-h">
        <h2 id="pipeline-h" className="mb-4 text-h4 font-semibold text-dash-text">Projects by stage</h2>
        <PipelineBar segments={pipeline} label="Projects by stage" />
      </section></Reveal>

      <Reveal><section className="clay p-5 sm:p-6" aria-labelledby="revenue-h">
        <h2 id="revenue-h" className="mb-3 text-h4 font-semibold text-dash-text">Verified revenue</h2>
        {revenueByCurrency.size === 0 ? (
          <p className="text-body-sm text-dash-text-2">No verified payments yet. Revenue shows here as soon as the first payment is verified.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {[...revenueByCurrency.entries()].map(([currency, amount]) => (
              <li key={currency} className="text-h3 font-bold tabular-nums text-dash-text"><CountUp value={amount} decimals={2} prefix={`${currency} `} /></li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-caption text-dash-text-3">Only payments a team member has verified are counted. Currencies are not converted.</p>
      </section></Reveal>
    </div>
  );
}
