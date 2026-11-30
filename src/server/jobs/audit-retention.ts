import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface AuditRetentionResult {
  auditLogsDeleted: number;
  securityEventsDeleted: number;
  [key: string]: unknown;
}

/**
 * Daily clean-up of old audit and security rows (migration 0067). The windows live in the database function so there is exactly one
 * place that decides what may be deleted: operational/security entries after 90 days, financial after 365, critical never.
 * Idempotent: running it twice deletes nothing the second time.
 */
export async function runAuditRetention(admin: SupabaseClient): Promise<AuditRetentionResult> {
  const { data, error } = await admin.rpc("fn_purge_expired_audit_logs");
  if (error) throw new Error(`audit retention failed: ${error.message}`);
  const row = (data ?? {}) as { audit_logs_deleted?: number; security_events_deleted?: number };
  return { auditLogsDeleted: row.audit_logs_deleted ?? 0, securityEventsDeleted: row.security_events_deleted ?? 0 };
}
