import { FileText } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import { DataTable, type DataRow, type Tone } from "@/components/dashboard/ui/DataTable";
import { formatDate } from "@/lib/project-status";
import { KpiCard } from "@/components/dashboard/ui/KpiCard";
import { CheckCircle2, Clock, PenLine } from "lucide-react";

const STATE_TONE: Record<string, Tone> = { draft: "neutral", sent: "warning", accepted: "success" };
const STATE_LABEL: Record<string, string> = { draft: "Draft", sent: "Sent, waiting", accepted: "Accepted" };

export default async function TeamContractsPage() {
  const supabase = await createServerSupabaseClient();
  const { data: contracts, error } = await supabase
    .from("contracts")
    .select("id, project_id, projects(title), contract_versions(id, version_number, state, sent_at, accepted_at)")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load contracts.");

  const rows: DataRow[] = (contracts ?? []).map((c) => {
    const project = Array.isArray(c.projects) ? c.projects[0] : c.projects;
    const latest = [...(c.contract_versions ?? [])].sort((a, b) => b.version_number - a.version_number)[0];
    const state = latest?.state ?? "";
    const moved = latest?.accepted_at ?? latest?.sent_at ?? null;
    return {
      id: c.id,
      cells: {
        project: { text: project?.title ?? "A project", href: c.project_id ? `/team/projects/${c.project_id}` : undefined },
        version: { text: latest ? `Version ${latest.version_number}` : "", sort: latest?.version_number ?? 0 },
        state: { text: state ? (STATE_LABEL[state] ?? state) : "", badge: STATE_TONE[state] ?? "neutral" },
        when: { text: moved ? formatDate(moved) : "", sort: moved ? Date.parse(moved) : 0, note: latest?.accepted_at ? "Accepted" : latest?.sent_at ? "Sent" : undefined },
      },
    };
  });

  const stateOf = (c: NonNullable<typeof contracts>[number]) => [...(c.contract_versions ?? [])].sort((a, b) => b.version_number - a.version_number)[0]?.state ?? "";
  const nSent = (contracts ?? []).filter((c) => stateOf(c) === "sent").length;
  const nDraft = (contracts ?? []).filter((c) => stateOf(c) === "draft").length;
  const nDone = (contracts ?? []).filter((c) => stateOf(c) === "accepted").length;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Contracts" description={nSent > 0 ? `${nSent} ${nSent === 1 ? "contract is" : "contracts are"} with a client, waiting for them to accept.` : "Every contract and where it stands. Open a project to review or send one."} />
      {rows.length > 0 && (
        <div className="clay-stagger grid gap-4 sm:grid-cols-3">
          <KpiCard label="Waiting for the client" value={nSent} icon={<Clock className="h-5 w-5" />} tone={nSent > 0 ? "attention" : "default"} />
          <KpiCard label="Drafts to finish" value={nDraft} icon={<PenLine className="h-5 w-5" />} />
          <KpiCard label="Accepted" value={nDone} icon={<CheckCircle2 className="h-5 w-5" />} />
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState icon={<FileText className="h-6 w-6" />} title="No contracts yet" description="When a client accepts a quote, you can generate its contract from the project page. It will be listed here from the draft onwards." />
      ) : (
        <DataTable
          caption="Contracts and their latest version"
          columns={[
            { key: "project", label: "Project", sortable: true },
            { key: "version", label: "Version", sortable: true },
            { key: "state", label: "Status", sortable: true },
            { key: "when", label: "Last change", sortable: true },
          ]}
          rows={rows}
          filterKey="state"
          filterLabel="Filter by status"
          sortKey="when"
          sortDir="desc"
          emptyText="No contracts match."
        />
      )}
    </div>
  );
}
