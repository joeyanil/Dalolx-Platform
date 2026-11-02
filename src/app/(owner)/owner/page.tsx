import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/foundations/Card";

export default async function OwnerOverviewPage() {
  const supabase = await createServerSupabaseClient();
  const [
    { count: projectCount, error: e1 },
    { count: activeCount, error: e2 },
    { count: orgCount, error: e3 },
    { count: pendingPayments, error: e4 },
  ] = await Promise.all([
    supabase.from("projects").select("id", { count: "exact", head: true }),
    supabase.from("projects").select("id", { count: "exact", head: true }).eq("status", "in_progress"),
    supabase.from("organizations").select("id", { count: "exact", head: true }).eq("kind", "client"),
    supabase.from("payments").select("id", { count: "exact", head: true }).eq("status", "submitted"),
  ]);

  if (e1 || e2 || e3 || e4) throw new Error("Could not load the owner overview.");

  const stats = [
    { label: "Total projects", value: projectCount ?? 0 },
    { label: "In progress", value: activeCount ?? 0 },
    { label: "Client organizations", value: orgCount ?? 0 },
    { label: "Payments awaiting review", value: pendingPayments ?? 0 },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Overview" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <p className="text-caption text-text-tertiary">{s.label}</p>
            <p className="mt-2 text-h2-sm font-semibold text-text-primary dark:text-text-primary-dark">{s.value}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
