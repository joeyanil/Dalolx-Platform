import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emitNotificationEvent } from "@/server/notifications/events";

export interface SystemAlert {
  eventType: string;
  title: string;
  body?: string;
}

/**
 * Founders + the owner: the audience this codebase already treats as "gets told about system-level
 * events" (fn_is_founder_or_owner's own definition). Queried directly rather than adding an RPC for a
 * two-table lookup.
 */
export async function getSystemAlertRecipients(admin: SupabaseClient): Promise<string[]> {
  const [{ data: founders }, { data: owners }] = await Promise.all([
    admin.from("user_roles").select("user_id, roles!inner(key)").eq("roles.key", "founder"),
    admin.from("system_owners").select("user_id"),
  ]);
  return [
    ...new Set([
      ...(founders ?? []).map((f: { user_id: string }) => f.user_id),
      ...(owners ?? []).map((o: { user_id: string }) => o.user_id),
    ]),
  ];
}

/**
 * Raise a Critical internal notification about a job run. Best-effort by construction
 * (emitNotificationEvent never throws) — an alerting problem must not turn a finished job into a failed one.
 */
export async function raiseJobAlert(admin: SupabaseClient, jobRunId: string, alert: SystemAlert): Promise<void> {
  const recipientIds = await getSystemAlertRecipients(admin);
  if (recipientIds.length === 0) {
    console.error("raiseJobAlert: no founder/owner recipients exist — alert not delivered:", alert.eventType, alert.title);
    return;
  }
  await emitNotificationEvent(admin, {
    eventType: alert.eventType,
    entityType: "job_runs",
    entityId: jobRunId,
    priority: "critical",
    title: alert.title,
    body: alert.body?.slice(0, 500),
    recipientUserIds: recipientIds,
  });
}
