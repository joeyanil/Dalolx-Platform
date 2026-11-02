import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";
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

  const [{ data: verifiedPayments, error: revenueError }, totalProjects, activeProjects, completedProjects, pendingPayments, openDisputes, newClientsThisMonth] = await Promise.all([
    supabase.from("payments").select("amount, currency").eq("status", "verified"),
    count(supabase, "projects", (q) => q),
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

  const metrics = [
    { label: "Active projects", value: activeProjects },
    { label: "Completion rate", value: `${completionRate}%` },
    { label: "Payments awaiting verification", value: pendingPayments },
    { label: "Disputed milestones", value: openDisputes },
    { label: "New clients (30d)", value: newClientsThisMonth },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Reports" actions={<ExportCsvLink href="/api/reports/export" />} />

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {metrics.map((m) => (
          <Card key={m.label}>
            <p className="text-h2 font-semibold text-text-primary dark:text-text-primary-dark">{m.value}</p>
            <p className="mt-1 text-body-sm text-text-secondary dark:text-text-secondary-dark">{m.label}</p>
          </Card>
        ))}
      </div>

      <Card>
        <h2 className="mb-3 text-h4 font-medium text-text-primary dark:text-text-primary-dark">Verified revenue</h2>
        {revenueByCurrency.size === 0 ? (
          <p className="text-body-sm text-text-tertiary">No verified payments yet.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {[...revenueByCurrency.entries()].map(([currency, amount]) => (
              <p key={currency} className="text-body text-text-primary dark:text-text-primary-dark">
                {amount.toLocaleString(undefined, { style: "currency", currency })}
              </p>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
