import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sanitizeAuditMetadata } from "@/server/audit/sanitize";

/**
 * Best-effort append to `security_events` (no INSERT policy exists, so this needs the admin
 * client — see admin-client.ts allow-list). Records WHO tried a privileged action they were
 * not entitled to (12_TESTING_ACCEPTANCE_SPEC.md §2.4: "the attempt itself is captured in
 * security_events"). Never throws: a logging failure must not change the response the caller
 * was about to send (a 403 stays a 403), but it IS reported to the server console so a broken
 * audit path is visible rather than silent.
 */
export async function recordSecurityEvent(
  admin: SupabaseClient,
  event: { userId: string | null; eventType: string; ip?: string | null; metadata?: Record<string, unknown> },
): Promise<void> {
  try {
    const { error } = await admin.from("security_events").insert({
      user_id: event.userId,
      event_type: event.eventType,
      ip: event.ip ?? null,
      metadata: event.metadata === undefined ? null : sanitizeAuditMetadata(event.metadata), // Invariant 11 — same minimization as audit_logs
    });
    if (error) console.error("security_events write failed", event.eventType, error.message);
  } catch (err) {
    console.error("security_events write threw", event.eventType, err);
  }
}
