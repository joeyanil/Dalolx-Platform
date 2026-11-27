import Link from "next/link";
import { ScrollText } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import { ExportCsvLink } from "@/components/dashboard/ExportCsvLink";
import { DataTable } from "@/components/dashboard/ui/DataTable";
import { cn } from "@/lib/cn";
import { writeAuditEvent } from "@/server/audit/log";

// audit_logs RLS (0013) restricts SELECT to owner/founder already — this
// page relies entirely on that policy plus the (owner)/owner layout's own
// route-level gate; it does not re-derive authorization a third way.
//
// 00_SYSTEM_INVARIANTS.md Invariant 12: reading audit logs is itself
// audited. Every load of this page writes its own AUDIT_LOG_ACCESSED event
// — deliberately visible in the log it produces, not something to hide.
export default async function OwnerAuditLogsPage({ searchParams }: { searchParams: Promise<{ entity_type?: string }> }) {
  const { entity_type: entityType } = await searchParams;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  // Awaited (Phase 10): see the export route — a floating promise may be dropped after the response.
  if (user) await writeAuditEvent({ actorId: user.id, action: "AUDIT_LOG_ACCESSED", entityType: "audit_logs", metadata: { via: "page", entity_type_filter: entityType ?? null } });

  let query = supabase
    .from("audit_logs")
    .select("id, actor_id, action, entity_type, entity_id, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (entityType) query = query.eq("entity_type", entityType);

  const [{ data: logs, error }, { data: entityTypes }] = await Promise.all([
    query,
    supabase.from("audit_logs").select("entity_type").limit(5000),
  ]);

  if (error) throw new Error("Could not load audit logs.");

  const uniqueEntityTypes = [...new Set((entityTypes ?? []).map((r) => r.entity_type).filter(Boolean))].sort();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Audit logs"
        description="The last 200 recorded actions, with who did them and when. Search it, filter it, or export it."
        actions={<ExportCsvLink href={entityType ? `/api/audit-logs/export?entity_type=${encodeURIComponent(entityType)}` : "/api/audit-logs/export"} />}
      />
      <p className="text-caption text-dash-text-3">Access to this page is logged.</p>

      {uniqueEntityTypes.length > 0 && (
        <nav aria-label="Filter by entity" className="flex flex-wrap gap-2">
          {[null, ...uniqueEntityTypes].map((t) => {
            const on = (entityType ?? null) === t;
            return (
              <Link
                key={t ?? "__all"}
                href={t ? `/owner/audit-logs?entity_type=${encodeURIComponent(t)}` : "/owner/audit-logs"}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-body-sm font-medium",
                  on ? "clay-accent" : "clay clay-press text-dash-text-2 hover:text-dash-text",
                )}
              >
                {t ?? "All"}
              </Link>
            );
          })}
        </nav>
      )}

      {!logs || logs.length === 0 ? (
        <EmptyState icon={<ScrollText className="h-6 w-6" />} title="No audit events yet" description="Nothing has been recorded yet. Sensitive actions across the platform are logged here the moment they happen." />
      ) : (
        <DataTable
          caption="Recorded actions, newest first"
          searchLabel="Search the audit log"
          pageSize={20}
          columns={[
            { key: "when", label: "When", sortable: true },
            { key: "action", label: "Action", sortable: true },
            { key: "entity", label: "Entity", sortable: true },
            { key: "actor", label: "Actor", sortable: true, mono: true },
          ]}
          rows={logs.map((l) => ({
            id: l.id,
            cells: {
              when: { text: new Date(l.created_at).toISOString().replace("T", " ").slice(0, 16) + " UTC", sort: Date.parse(l.created_at) },
              action: { text: l.action },
              entity: { text: l.entity_type ?? "", note: l.entity_id ? `${l.entity_id.slice(0, 8)}…` : undefined },
              actor: { text: l.actor_id ? `${l.actor_id.slice(0, 8)}…` : "system" },
            },
          }))}
          sortKey="when"
          sortDir="desc"
          emptyText="No events match."
        />
      )}
    </div>
  );
}
