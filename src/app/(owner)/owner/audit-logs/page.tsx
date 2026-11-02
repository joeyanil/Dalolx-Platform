import Link from "next/link";
import { ScrollText } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/foundations/EmptyState";
import { ExportCsvLink } from "@/components/dashboard/ExportCsvLink";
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
        description="The last 200 recorded actions."
        actions={<ExportCsvLink href={entityType ? `/api/audit-logs/export?entity_type=${encodeURIComponent(entityType)}` : "/api/audit-logs/export"} />}
      />
      <p className="text-caption text-text-tertiary">Access to this page is logged.</p>

      {uniqueEntityTypes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Link
            href="/owner/audit-logs"
            className={cn(
              "inline-flex h-8 items-center rounded-full border px-3 text-caption font-medium",
              !entityType
                ? "border-action bg-action text-background dark:border-action-dark dark:bg-action-dark dark:text-action-active"
                : "border-border-subtle text-text-secondary hover:bg-background dark:border-border-subtle-dark dark:text-text-secondary-dark dark:hover:bg-surface-dark-raised"
            )}
          >
            All
          </Link>
          {uniqueEntityTypes.map((t) => (
            <Link
              key={t}
              href={`/owner/audit-logs?entity_type=${encodeURIComponent(t)}`}
              className={cn(
                "inline-flex h-8 items-center rounded-full border px-3 text-caption font-medium",
                entityType === t
                  ? "border-action bg-action text-background dark:border-action-dark dark:bg-action-dark dark:text-action-active"
                  : "border-border-subtle text-text-secondary hover:bg-background dark:border-border-subtle-dark dark:text-text-secondary-dark dark:hover:bg-surface-dark-raised"
              )}
            >
              {t}
            </Link>
          ))}
        </div>
      )}

      {!logs || logs.length === 0 ? (
        <EmptyState icon={<ScrollText className="h-6 w-6" />} title="No audit events yet" description="Sensitive actions across the platform are recorded here." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-body-sm">
            <thead>
              <tr className="border-b border-border-subtle text-left text-caption text-text-tertiary dark:border-border-subtle-dark">
                <th className="py-2 pr-4 font-medium">When</th>
                <th className="py-2 pr-4 font-medium">Action</th>
                <th className="py-2 pr-4 font-medium">Entity</th>
                <th className="py-2 font-medium">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle dark:divide-border-subtle-dark">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-4 text-text-tertiary">{new Date(l.created_at).toLocaleString()}</td>
                  <td className="py-2 pr-4 font-medium text-text-primary dark:text-text-primary-dark">{l.action}</td>
                  <td className="py-2 pr-4 text-text-secondary dark:text-text-secondary-dark">{l.entity_type}{l.entity_id ? ` (${l.entity_id.slice(0, 8)}…)` : ""}</td>
                  <td className="py-2 text-text-tertiary">{l.actor_id ? `${l.actor_id.slice(0, 8)}…` : "system"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
