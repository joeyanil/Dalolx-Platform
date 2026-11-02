import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/foundations/StatusBadge";
import { EmptyState } from "@/components/foundations/EmptyState";
import { FileText } from "lucide-react";

const STATE_TONE: Record<string, "neutral" | "success" | "warning" | "error" | "info"> = {
  draft: "neutral",
  sent: "warning",
  accepted: "success",
};

export default async function TeamContractsPage() {
  const supabase = await createServerSupabaseClient();
  const { data: contracts, error } = await supabase
    .from("contracts")
    .select("id, project_id, projects(title), contract_versions(id, version_number, state, sent_at, accepted_at)")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load contracts.");

  const rows = (contracts ?? []).map((c) => {
    const project = Array.isArray(c.projects) ? c.projects[0] : c.projects;
    const versions = c.contract_versions ?? [];
    const latest = [...versions].sort((a, b) => b.version_number - a.version_number)[0];
    return { id: c.id, projectTitle: project?.title ?? "Unknown project", latest };
  });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Contracts" />

      {rows.length === 0 ? (
        <EmptyState icon={<FileText className="h-6 w-6" />} title="No contracts yet" description="Contracts appear once a quote is accepted." />
      ) : (
        <div className="divide-y divide-border-subtle border-t border-border-subtle dark:divide-border-subtle-dark dark:border-border-subtle-dark">
          {rows.map((r) => (
            <div key={r.id} className="flex items-center justify-between py-4">
              <div>
                <p className="text-body font-medium text-text-primary dark:text-text-primary-dark">{r.projectTitle}</p>
                {r.latest && <p className="text-caption text-text-tertiary">Version {r.latest.version_number}</p>}
              </div>
              {r.latest && <StatusBadge label={r.latest.state} tone={STATE_TONE[r.latest.state] ?? "neutral"} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
