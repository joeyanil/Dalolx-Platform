import "server-only";
import { createAdminClient } from "@/server/supabase/admin-client";
import { sanitizeAuditMetadata } from "@/server/audit/sanitize";

export { sanitizeAuditMetadata };

interface AuditEventInput {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string;
  /** Minimized by convention (Invariant 11) — a short structured note, never
   *  a duplicated copy of the affected record. */
  metadata?: Record<string, unknown>;
  /** Master Spec §6.10 / Invariant 1. Defaults to 'operational' — the least-
   *  sensitive tier, matching what most events actually are. Passed
   *  explicitly as 'critical' by ownership transfer and as 'security' by
   *  sensitive system_settings changes; everything else stays at the default. */
  retentionClass?: "critical" | "financial" | "security" | "operational";
}

/**
 * THE ONLY INSERT PATH INTO `audit_logs` anywhere in the codebase.
 * audit_logs has no INSERT RLS policy for any interactive role (migration
 * 0013) — this function's use of the admin client is exactly why that's safe:
 * there is exactly one call site to review, not fifty.
 */
export async function writeAuditEvent(event: AuditEventInput): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.from("audit_logs").insert({
    actor_id: event.actorId,
    action: event.action,
    entity_type: event.entityType,
    entity_id: event.entityId ?? null,
    metadata: event.metadata === undefined ? null : sanitizeAuditMetadata(event.metadata),
    retention_class: event.retentionClass ?? "operational",
  });
  if (error) {
    // Deliberately does not throw further up in most call sites — a failed
    // audit write should be alerted on (01_SYSTEM_ARCHITECTURE.md §10) but
    // must not itself block the underlying action from completing. Route
    // handlers that consider the audit trail load-bearing for their specific
    // action (rare) can catch and handle differently.
    console.error("AUDIT WRITE FAILED — investigate immediately", event.action, error);
  }
}
